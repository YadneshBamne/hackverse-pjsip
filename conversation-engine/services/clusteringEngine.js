'use strict';

const Grievance = require('../models/Grievance');
const IncidentCluster = require('../models/IncidentCluster');
const logger = require('../utils/logger');

/**
 * Checks if a newly created grievance triggers a new cluster or belongs to an existing one.
 * Runs aggregation over rolling 48 hours in the same category and locality.
 * @param {object} newGrievance - The grievance document object.
 */
async function processClustering(newGrievance) {
  try {
    const category = newGrievance.category;
    const locality = newGrievance.location;
    const thresholdHours = 48;
    const sinceDate = new Date(Date.now() - thresholdHours * 60 * 60 * 1000);

    // 1. Fetch matching active grievances from last 48 hours
    const matches = await Grievance.find({
      category: category,
      location: { $regex: new RegExp(locality, 'i') },
      createdAt: { $gte: sinceDate },
      status: { $in: ['open', 'in_progress'] }
    });

    if (matches.length < 5) {
      return; // Under clustering threshold
    }

    // 2. Check if a cluster already exists
    const clusterLocality = locality.toLowerCase().replace(/\s+/g, '_');
    const clusterId = `CL-${category}-${clusterLocality}`;
    let cluster = await IncidentCluster.findOne({ clusterId: clusterId });

    if (!cluster) {
      logger.info(`[Clustering] Creating new incident cluster: "${clusterId}"`);
      cluster = new IncidentCluster({
        clusterId: clusterId,
        category: category,
        locality: locality,
        status: 'active',
        priority: 'high',
        ticketIds: [],
        affectedCitizensCount: 0
      });
    }

    // 3. Accumulate ticket IDs and update counts
    const existingIds = cluster.ticketIds.map(id => id.toString());
    matches.forEach(m => {
      if (!existingIds.includes(m._id.toString())) {
        cluster.ticketIds.push(m._id);
      }
    });

    cluster.affectedCitizensCount = cluster.ticketIds.length;
    cluster.lastOccurredAt = new Date();
    
    // Escalate cluster priority if it grows very large
    if (cluster.affectedCitizensCount >= 15) {
      cluster.priority = 'urgent';
    }
    await cluster.save();

    // 4. Update member tickets: elevate priority and compress SLA deadlines by 50%
    for (const ticketId of cluster.ticketIds) {
      const ticket = await Grievance.findById(ticketId);
      if (ticket) {
        let changed = false;
        if (ticket.priority !== cluster.priority) {
          ticket.priority = cluster.priority;
          changed = true;
        }

        // Reduce remaining SLA time by 50% for high public impact
        if (ticket.createdAt && ticket.slaDeadline) {
          const now = Date.now();
          const currentDeadline = new Date(ticket.slaDeadline).getTime();
          if (currentDeadline > now) {
            const remaining = currentDeadline - now;
            const newDeadline = new Date(now + remaining * 0.5);
            ticket.slaDeadline = newDeadline;
            changed = true;
          }
        }

        if (changed) {
          await ticket.save();
        }
      }
    }
    logger.info(`[Clustering] Aggregated ${cluster.affectedCitizensCount} tickets in cluster "${clusterId}". Elevated priority to ${cluster.priority}.`);
  } catch (err) {
    logger.error(`[Clustering] Error processing incident cluster: ${err.message}`);
  }
}

module.exports = { processClustering };
