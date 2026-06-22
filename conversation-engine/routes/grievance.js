'use strict';

/**
 * routes/grievance.js
 * REST API for citizen grievance management.
 * Mounted at /grievance in server.js.
 *
 * Endpoints:
 *   GET    /            — List all grievances (paginated)
 *   GET    /stats       — Grievance statistics by category
 *   GET    /session/:sessionId — Get grievances for a specific session
 *   GET    /:id         — Get single grievance by MongoDB _id
 *   PUT    /:id/status  — Update grievance status
 */

const express = require('express');
const router = express.Router();
const Grievance = require('../models/Grievance');
const logger = require('../utils/logger');

const VALID_STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
const VALID_CATEGORIES = [
  'road', 'water', 'electricity', 'sanitation',
  'healthcare', 'education', 'corruption', 'noise', 'other',
];

// ────────────────────────────────────────────────────────────────────────────────
// GET /grievance/stats
// Returns grievance counts grouped by category (and priority).
// Must be defined BEFORE /:id to avoid route conflict.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const byCategory = await Grievance.aggregate([
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const byStatus = await Grievance.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const byPriority = await Grievance.aggregate([
      { $group: { _id: '$priority', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const total = await Grievance.countDocuments();

    return res.json({
      total,
      byCategory: byCategory.reduce((acc, { _id, count }) => {
        acc[_id] = count;
        return acc;
      }, {}),
      byStatus: byStatus.reduce((acc, { _id, count }) => {
        acc[_id] = count;
        return acc;
      }, {}),
      byPriority: byPriority.reduce((acc, { _id, count }) => {
        acc[_id] = count;
        return acc;
      }, {}),
    });
  } catch (err) {
    logger.error(`[GrievanceRoute] GET /stats error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get grievance stats' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /grievance/session/:sessionId
// Returns all grievances linked to a specific session.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/session/:sessionId', async (req, res) => {
  try {
    const grievances = await Grievance.find({
      sessionId: req.params.sessionId,
    }).sort({ createdAt: -1 });

    return res.json({ grievances, count: grievances.length });
  } catch (err) {
    logger.error(`[GrievanceRoute] GET /session/:id error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get session grievances' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /grievance
// Lists all grievances with optional filtering and pagination.
// Query params: page, limit, category, status, priority, from, to
// ────────────────────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    // Build filter
    const filter = {};
    if (req.query.category && VALID_CATEGORIES.includes(req.query.category)) {
      filter.category = req.query.category;
    }
    if (req.query.status && VALID_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.priority) {
      filter.priority = req.query.priority;
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) filter.createdAt.$lte = new Date(req.query.to + 'T23:59:59Z');
    }

    const [grievances, total] = await Promise.all([
      Grievance.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-rawTranscript -extractedData'), // Exclude large fields from list view
      Grievance.countDocuments(filter),
    ]);

    return res.json({
      grievances,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1,
      },
    });
  } catch (err) {
    logger.error(`[GrievanceRoute] GET / error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to list grievances' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /grievance/:id
// Returns a single grievance by MongoDB _id or ticketId.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Support lookup by ticketId (GRV-YYYY-NNNN) or MongoDB ObjectId
    const query = id.startsWith('GRV-')
      ? { ticketId: id }
      : { _id: id };

    const grievance = await Grievance.findOne(query);
    if (!grievance) {
      return res.status(404).json({ error: `Grievance not found: ${id}` });
    }

    return res.json(grievance);
  } catch (err) {
    logger.error(`[GrievanceRoute] GET /:id error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get grievance' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// PUT /grievance/:id/status
// Updates the status of a grievance. Supports lookup by _id or ticketId.
// Body: { status: 'open'|'in_progress'|'resolved'|'closed' }
// ────────────────────────────────────────────────────────────────────────────────
router.put('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`,
      });
    }

    const query = id.startsWith('GRV-') ? { ticketId: id } : { _id: id };

    const updateData = { status };
    if (status === 'resolved' || status === 'closed') {
      updateData.resolvedAt = new Date();
    }

    const grievance = await Grievance.findOneAndUpdate(
      query,
      { $set: updateData },
      { new: true }
    );

    if (!grievance) {
      return res.status(404).json({ error: `Grievance not found: ${id}` });
    }

    logger.info(`[GrievanceRoute] Grievance ${grievance.ticketId} status → ${status}`);

    return res.json({
      success: true,
      ticketId: grievance.ticketId,
      status: grievance.status,
      resolvedAt: grievance.resolvedAt,
    });
  } catch (err) {
    logger.error(`[GrievanceRoute] PUT /:id/status error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to update grievance status' });
  }
});

module.exports = router;
