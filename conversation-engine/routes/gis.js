'use strict';

const express = require('express');
const Grievance = require('../models/Grievance');
const IncidentCluster = require('../models/IncidentCluster');
const { verifyToken } = require('./auth');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * GET /api/v1/gis/heatmaps
 * Groups active tickets by locality to construct coordinates heatmap points.
 */
router.get('/heatmaps', verifyToken, async (req, res) => {
  try {
    const heatmaps = await Grievance.aggregate([
      {
        $match: {
          status: { $in: ['open', 'assigned', 'in_progress'] },
          location: { $ne: null }
        }
      },
      {
        $group: {
          _id: "$location",
          count: { $sum: 1 },
          categoryDistribution: {
            $push: "$category"
          }
        }
      },
      {
        $project: {
          locality: "$_id",
          count: 1,
          // Simulated geolocation mapping for standard municipalities
          coordinates: {
            $cond: {
              if: { $eq: ["$_id", "Sector 5 Market"] },
              then: [28.6139, 77.2090], // Delhi central standard
              else: [28.6200, 77.2200]
            }
          }
        }
      }
    ]);

    res.json({ success: true, heatmaps });
  } catch (err) {
    logger.error(`[GIS] Heatmaps aggregation failed: ${err.message}`);
    res.status(500).json({ error: 'Failed to retrieve GIS heatmap coordinates' });
  }
});

/**
 * GET /api/v1/gis/clusters
 * Retrieves active Incident Clusters to draw overlay shapes on Leaflet.
 */
router.get('/clusters', verifyToken, async (req, res) => {
  try {
    const activeClusters = await IncidentCluster.find({ status: 'active' });
    const formattedClusters = activeClusters.map(c => {
      // Map locality strings to standard coordinate rings (simulated ward bounds)
      let bounds = [
        [28.6100, 77.2000],
        [28.6180, 77.2000],
        [28.6180, 77.2180],
        [28.6100, 77.2180]
      ];
      if (c.locality.toLowerCase().includes('sector')) {
        bounds = [
          [28.6120, 77.2050],
          [28.6160, 77.2050],
          [28.6160, 77.2150],
          [28.6120, 77.2150]
        ];
      }
      return {
        clusterId: c.clusterId,
        category: c.category,
        locality: c.locality,
        affectedCount: c.affectedCitizensCount,
        priority: c.priority,
        bounds: bounds
      };
    });

    res.json({ success: true, clusters: formattedClusters });
  } catch (err) {
    logger.error(`[GIS] Clusters query failed: ${err.message}`);
    res.status(500).json({ error: 'Failed to retrieve GIS clusters mapping data' });
  }
});

module.exports = router;
