'use strict';

/**
 * services/campaignEngine.js
 * Proactive Outbound AI Campaign Engine.
 * Schedules outbound calls via ARI, implements retry logic,
 * and passes campaign metadata to Stasis application.
 */

const logger = require('./logger');
const { getAriInstance } = require('./ari');

// Outbound retry queue
const campaignQueue = [];

/**
 * Queues a new campaign outreach call.
 *
 * @param {string} destination - extension, e.g. '1001'
 * @param {string} campaignId  - campaign identifier
 * @param {object} [details]   - optional payload details
 */
async function queueCampaignCall(destination, campaignId, details = {}) {
  logger.info(`[CampaignEngine] Queuing outbound call to PJSIP/${destination} for campaign '${campaignId}'`);
  campaignQueue.push({
    destination,
    campaignId,
    details,
    retries: 0,
    status: 'queued'
  });
}

// Background scheduler running every 15 seconds to throttle dialing
setInterval(async () => {
  const nextCall = campaignQueue.find(c => c.status === 'queued');
  if (!nextCall) return;

  nextCall.status = 'dialing';
  logger.info(`[CampaignEngine] Triggering dial for outbound PJSIP/${nextCall.destination}`);

  const client = getAriInstance();
  if (!client) {
    logger.warn('[CampaignEngine] ARI client not ready. Deferring campaign call.');
    nextCall.status = 'queued'; // defer
    return;
  }

  try {
    // Originate call to outbound destination and bridge it directly to our Stasis AI application
    await client.channels.originate({
      endpoint: `PJSIP/${nextCall.destination}`,
      app: 'ai_calling_agent',
      appArgs: `campaignId=${nextCall.campaignId}`,
      callerId: `Campaign AI <900>`,
      variables: {
        direction: 'outbound',
        campaignId: nextCall.campaignId
      }
    });

    nextCall.status = 'completed';
    logger.info(`[CampaignEngine] Successfully connected outbound call to PJSIP/${nextCall.destination}`);
  } catch (err) {
    logger.error(`[CampaignEngine] Originate dial failed to PJSIP/${nextCall.destination}: ${err.message}`);
    nextCall.retries++;
    
    if (nextCall.retries < 3) {
      nextCall.status = 'queued'; // Requeue
      logger.info(`[CampaignEngine] Requeued call to PJSIP/${nextCall.destination} for retry (Attempt ${nextCall.retries + 1}/3)`);
    } else {
      nextCall.status = 'failed';
      logger.error(`[CampaignEngine] Outbound call to PJSIP/${nextCall.destination} aborted. Max retries exceeded.`);
    }
  }
}, 15000);

module.exports = {
  queueCampaignCall
};
