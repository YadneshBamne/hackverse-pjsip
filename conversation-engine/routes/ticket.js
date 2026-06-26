'use strict';

const express = require('express');
const crypto = require('crypto');
const Grievance = require('../models/Grievance');
const OutboundQueue = require('../models/OutboundQueue');
const AuditLog = require('../models/AuditLog');
const { verifyToken, requireRole } = require('./auth');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * GET /api/v1/tickets/search
 * Advanced ticket searching and paginated filtering.
 */
router.get('/search', verifyToken, async (req, res) => {
  try {
    const { category, priority, status, search, page = 1, limit = 10 } = req.query;
    const filter = {};

    if (category) filter.category = category;
    if (priority) filter.priority = priority;
    if (status) filter.status = status;
    
    // Check if user is a DEPARTMENT_MANAGER - restrict search to their department category
    if (req.user.role === 'DEPARTMENT_MANAGER' && req.user.department) {
      filter.category = req.user.department;
    }

    if (search) {
      filter.$or = [
        { ticketId: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { location: { $regex: search, $options: 'i' } },
        { citizenName: { $regex: search, $options: 'i' } }
      ];
    }

    const skipIndex = (page - 1) * limit;
    const total = await Grievance.countDocuments(filter);
    const tickets = await Grievance.find(filter)
      .sort({ createdAt: -1 })
      .skip(skipIndex)
      .limit(parseInt(limit));

    res.json({
      success: true,
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      tickets
    });
  } catch (err) {
    logger.error(`[Tickets] Search failed: ${err.message}`);
    res.status(500).json({ error: 'Search query failed' });
  }
});

/**
 * PUT /api/v1/tickets/:id/assign
 * Assigns a ticket to a support officer.
 */
router.put('/:id/assign', verifyToken, requireRole(['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER']), async (req, res) => {
  try {
    const { assignedTo } = req.body;
    const ticket = await Grievance.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const oldAssignee = ticket.assignedTo;
    ticket.assignedTo = assignedTo;
    ticket.status = 'assigned';
    
    ticket.auditLog.push({
      fromStatus: ticket.status,
      toStatus: 'assigned',
      changedBy: req.user.username,
      reason: `Assigned ticket to ${assignedTo}`
    });
    await ticket.save();

    // Log enterprise audit log
    await AuditLog.create({
      userId: req.user.id,
      username: req.user.username,
      action: 'TICKET_ASSIGNMENT',
      targetType: 'Grievance',
      targetId: ticket._id.toString(),
      description: `Assigned ticket ${ticket.ticketId} to ${assignedTo}`,
      changes: { oldValue: oldAssignee, newValue: assignedTo }
    });

    res.json({ success: true, ticket });
  } catch (err) {
    logger.error(`[Tickets] Assignment failed: ${err.message}`);
    res.status(500).json({ error: 'Assignment failed' });
  }
});

/**
 * PUT /api/v1/tickets/:id/status
 * Updates ticket resolution status. Resolving triggers outbound feedback loop.
 */
router.put('/:id/status', verifyToken, async (req, res) => {
  try {
    const { status, reason } = req.body;
    const ticket = await Grievance.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    // Role verification logic
    if (req.user.role === 'DEPARTMENT_MANAGER' && req.user.department !== ticket.category) {
      return res.status(403).json({ error: 'Forbidden: Cannot edit tickets outside your department category.' });
    }

    const oldStatus = ticket.status;
    ticket.status = status;
    
    ticket.auditLog.push({
      fromStatus: oldStatus,
      toStatus: status,
      changedBy: req.user.username,
      reason: reason || 'Status updated via command panel'
    });

    if (status === 'resolved') {
      ticket.resolvedAt = new Date();

      // Trigger automatic Outbound CSAT Survey scheduling
      const outboundCall = new OutboundQueue({
        callId: crypto.randomUUID(),
        ticketId: ticket.ticketId,
        phone: ticket.contactNumber || 'unknown',
        callType: 'resolution_verification',
        status: 'pending',
        nextRetryTime: new Date(Date.now() + 5000), // Queue immediately (within 5 seconds)
        variables: {
          citizenName: ticket.citizenName || 'Citizen',
          category: ticket.category
        }
      });
      await outboundCall.save();
      logger.info(`[OutboundDialer] Queued resolution feedback call for ticket: ${ticket.ticketId}`);
    }

    await ticket.save();

    await AuditLog.create({
      userId: req.user.id,
      username: req.user.username,
      action: 'TICKET_STATUS_UPDATE',
      targetType: 'Grievance',
      targetId: ticket._id.toString(),
      description: `Updated status of ${ticket.ticketId} from ${oldStatus} to ${status}`,
      changes: { oldValue: oldStatus, newValue: status }
    });

    res.json({ success: true, ticket });
  } catch (err) {
    logger.error(`[Tickets] Status update failed: ${err.message}`);
    res.status(500).json({ error: 'Status update failed' });
  }
});

/**
 * POST /api/v1/tickets/:id/notes
 * Adds internal comments / notes to a ticket.
 */
router.post('/:id/notes', verifyToken, async (req, res) => {
  try {
    const { note } = req.body;
    const ticket = await Grievance.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    ticket.auditLog.push({
      fromStatus: ticket.status,
      toStatus: ticket.status,
      changedBy: req.user.username,
      reason: `Internal Note: ${note}`
    });
    await ticket.save();

    await AuditLog.create({
      userId: req.user.id,
      username: req.user.username,
      action: 'TICKET_NOTE_ADD',
      targetType: 'Grievance',
      targetId: ticket._id.toString(),
      description: `Added internal note to ticket ${ticket.ticketId}`
    });

    res.json({ success: true, ticket });
  } catch (err) {
    logger.error(`[Tickets] Note creation failed: ${err.message}`);
    res.status(500).json({ error: 'Failed to add note' });
  }
});

/**
 * POST /api/v1/tickets/:id/merge
 * Merges duplicate child tickets into a primary parent ticket.
 */
router.post('/:id/merge', verifyToken, requireRole(['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR']), async (req, res) => {
  try {
    const { childTicketId } = req.body;
    const parentTicket = await Grievance.findById(req.params.id);
    const childTicket = await Grievance.findOne({ ticketId: childTicketId });

    if (!parentTicket || !childTicket) {
      return res.status(404).json({ error: 'Parent or Child Ticket not found' });
    }

    // Merge logic
    childTicket.status = 'closed';
    childTicket.isDuplicate = true;
    childTicket.parentTicketId = parentTicket.ticketId;
    childTicket.auditLog.push({
      fromStatus: childTicket.status,
      toStatus: 'closed',
      changedBy: req.user.username,
      reason: `Merged as duplicate into parent ticket ${parentTicket.ticketId}`
    });
    await childTicket.save();

    parentTicket.auditLog.push({
      fromStatus: parentTicket.status,
      toStatus: parentTicket.status,
      changedBy: req.user.username,
      reason: `Merged child duplicate ticket ${childTicket.ticketId} into this record.`
    });
    await parentTicket.save();

    await AuditLog.create({
      userId: req.user.id,
      username: req.user.username,
      action: 'TICKET_MERGE',
      targetType: 'Grievance',
      targetId: parentTicket._id.toString(),
      description: `Merged child ticket ${childTicket.ticketId} into parent ticket ${parentTicket.ticketId}`
    });

    res.json({ success: true, parentTicket });
  } catch (err) {
    logger.error(`[Tickets] Ticket merge failed: ${err.message}`);
    res.status(500).json({ error: 'Merge operation failed' });
  }
});

/**
 * GET /api/v1/tickets/export/csv
 * Exports all tickets as a CSV file download.
 */
router.get('/export/csv', verifyToken, async (req, res) => {
  try {
    const reportingService = require('../services/reportingService');
    const filter = {};
    if (req.user.role === 'DEPARTMENT_MANAGER' && req.user.department) {
      filter.category = req.user.department;
    }
    const csvContent = await reportingService.generateGrievanceCSV(filter);
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=grievances_report.csv');
    res.status(200).send(csvContent);
  } catch (err) {
    logger.error(`[Tickets] CSV export failed: ${err.message}`);
    res.status(500).json({ error: 'Export failed' });
  }
});

/**
 * GET /api/v1/tickets/export/pdf
 * Exports a department report as PDF data.
 */
router.get('/export/pdf', verifyToken, async (req, res) => {
  try {
    const reportingService = require('../services/reportingService');
    const department = req.query.department || 'Public Works Department (PWD)';
    const reportData = await reportingService.generateDepartmentReportData(department);
    res.json({ success: true, report: reportData });
  } catch (err) {
    logger.error(`[Tickets] PDF data export failed: ${err.message}`);
    res.status(500).json({ error: 'Export failed' });
  }
});

module.exports = router;
