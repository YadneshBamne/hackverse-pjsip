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
    const rawHeatmaps = await Grievance.aggregate([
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
      }
    ]);

    const heatmaps = rawHeatmaps.map(h => {
      const locality = h._id || 'Unknown';
      // Generate stable coordinates near Thane (19.2183, 72.9781) based on locality name hash
      let hash = 0;
      for (let i = 0; i < locality.length; i++) {
        hash = locality.charCodeAt(i) + ((hash << 5) - hash);
      }
      const latOffset = ((Math.abs(hash) % 100) / 2000) * (hash % 2 === 0 ? 1 : -1);
      const lngOffset = (((Math.abs(hash) >> 8) % 100) / 2000) * (hash % 3 === 0 ? 1 : -1);
      
      const lat = 19.2183 + latOffset;
      const lng = 72.9781 + lngOffset;
      
      return {
        locality,
        count: h.count,
        coordinates: [lat, lng]
      };
    });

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
      // Map locality strings to standard coordinate rings near Thane based on stable hash
      let hash = 0;
      for (let i = 0; i < c.locality.length; i++) {
        hash = c.locality.charCodeAt(i) + ((hash << 5) - hash);
      }
      const centerLat = 19.2183 + ((Math.abs(hash) % 80) / 2000) * (hash % 2 === 0 ? 1 : -1);
      const centerLng = 72.9781 + (((Math.abs(hash) >> 8) % 80) / 2000) * (hash % 3 === 0 ? 1 : -1);
      
      const bounds = [
        [centerLat - 0.003, centerLng - 0.004],
        [centerLat + 0.003, centerLng - 0.004],
        [centerLat + 0.003, centerLng + 0.004],
        [centerLat - 0.003, centerLng + 0.004]
      ];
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
