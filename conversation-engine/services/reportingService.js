'use strict';

const fs = require('fs');
const path = require('path');
const Grievance = require('../models/Grievance');
const logger = require('../utils/logger');

/**
 * Generates a CSV data file containing grievance records.
 * @param {object} filter - MongoDB query filter parameters.
 * @returns {Promise<string>} Clean CSV formatted string.
 */
async function generateGrievanceCSV(filter = {}) {
  try {
    const grievances = await Grievance.find(filter).sort({ createdAt: -1 });
    const headers = ['Ticket ID', 'Category', 'Department', 'Priority', 'Status', 'Location', 'Citizen Name', 'Contact Number', 'Created At', 'Resolved At'];
    
    const rows = grievances.map(g => [
      g.ticketId,
      g.category,
      g.department || 'Unassigned',
      g.priority,
      g.status,
      g.location || 'N/A',
      g.citizenName || 'N/A',
      g.contactNumber || 'N/A',
      g.createdAt ? g.createdAt.toISOString() : 'N/A',
      g.resolvedAt ? g.resolvedAt.toISOString() : 'N/A'
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.map(field => `"${String(field).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    return csvContent;
  } catch (err) {
    logger.error(`[Reporting] CSV generation failed: ${err.message}`);
    throw err;
  }
}

/**
 * Builds structured JSON metadata representing a PDF department report.
 * @param {string} departmentName
 * @returns {Promise<object>} Report metrics packet.
 */
async function generateDepartmentReportData(departmentName) {
  try {
    const grievances = await Grievance.find({ department: departmentName });
    const activeCount = grievances.filter(g => ['open', 'assigned', 'in_progress'].includes(g.status)).length;
    const resolvedCount = grievances.filter(g => g.status === 'resolved').length;
    const closedCount = grievances.filter(g => g.status === 'closed').length;

    // Calculate SLA breaches
    const now = Date.now();
    const slaBreached = grievances.filter(g => 
      g.status !== 'resolved' && g.status !== 'closed' && g.slaDeadline && new Date(g.slaDeadline).getTime() < now
    ).length;

    return {
      reportType: 'Department Performance',
      department: departmentName,
      generatedAt: new Date().toISOString(),
      summary: {
        totalTickets: grievances.length,
        active: activeCount,
        resolved: resolvedCount,
        closed: closedCount,
        slaBreached: slaBreached
      },
      efficiencyRate: grievances.length > 0 
        ? parseFloat(((resolvedCount + closedCount) / grievances.length * 100).toFixed(2)) 
        : 100.00
    };
  } catch (err) {
    logger.error(`[Reporting] Department report generation failed: ${err.message}`);
    throw err;
  }
}

module.exports = {
  generateGrievanceCSV,
  generateDepartmentReportData
};
