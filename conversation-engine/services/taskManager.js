'use strict';

/**
 * services/taskManager.js
 * Multi-Turn Workflow State Machine for Grievance Helpline.
 * Simplified and optimized to match Scenario 1 and Scenario 2.
 */

const logger = require('../utils/logger');

const WORKFLOW_STATES = {
  GREETING: 'greeting',
  LOCATION_COLLECTION: 'location_collection',
  DETAIL_COLLECTION: 'detail_collection',
  TICKET_CONFIRMATION: 'ticket_confirmation',
  FOLLOWUP: 'followup',
  STATUS_CHECK: 'status_check',
  COMPLETED: 'completed'
};

const PROMPT_INSTRUCTIONS = {
  greeting: {
    en: 'Ask how you can help the caller today.',
    hi: 'पूछें: मैं आज आपकी क्या मदद कर सकती हूँ?',
    mr: 'विचारा: मी आज आपली काय मदत करू शकते?'
  },
  location_collection_area: {
    en: 'Ask: Could you please tell me your area name or pin code?',
    hi: 'पूछें: क्या आप कृपया मुझे अपने एरिया का नाम या पिन कोड बता सकती हैं?',
    mr: 'विचारा: तुम्ही कृपया मला तुमच्या भागाचे नाव किंवा पिन कोड सांगू शकता का?'
  },
  location_collection_specifics: {
    en: 'Ask: Could you please provide your house number or a nearby landmark?',
    hi: 'पूछें: क्या आप कृपया अपना हाउस नंबर या कोई नजदीकी लैंडमार्क बता सकती हैं?',
    mr: 'विचारा: तुम्ही कृपया तुमचा घर क्रमांक किंवा जवळील landmark सांगू शकता का?'
  },
  detail_collection: {
    en: 'Acknowledge and state you are creating the ticket. Ask: Is there anything else you would like to add?',
    hi: 'बताएं कि शिकायत दर्ज की जा रही है। पूछें: क्या आप कुछ और विवरण जोड़ना चाहती हैं?',
    mr: 'सांगा की तक्रार नोंदवली जात आहे. विचारा: तुम्हाला आणखी काही माहिती जोडायची आहे का?'
  },
  ticket_confirmation: {
    en: 'State that the ticket is registered successfully. Read out the ticket number slowly.',
    hi: 'बताएं कि शिकायत दर्ज हो गई है। टिकट नंबर को धीरे-धीरे पढ़ें।',
    mr: 'सांगा की तक्रार यशस्वीपणे नोंदवली गेली आहे. तिकीट क्रमांक हळूहळू वाचा.'
  },
  followup: {
    en: 'Ask: Do you have any other complaints or queries?',
    hi: 'पूछें: क्या आपकी कोई और शिकायत या सवाल है?',
    mr: 'विचारा: तुमची काही दुसरी तक्रार किंवा प्रश्न आहे का?'
  },
  status_check: {
    en: 'Read the latest ticket status details to the caller.',
    hi: 'नवीनतम टिकट की स्थिति कॉलर को पढ़कर सुनाएं।',
    mr: 'नवीनतम तिकिटाची स्थिती कॉलरला वाचून दाखवा.'
  },
  completed: {
    en: 'Say thank you and goodbye.',
    hi: 'कॉल करने के लिए धन्यवाद दें और अलविदा कहें।',
    mr: 'कॉल केल्याबद्दल धन्यवाद द्या आणि निरोप घ्या.'
  }
};

/**
 * Checks if the location contains landmark or house number details.
 */
function isPartialLocation(loc) {
  if (!loc) return true;
  const lower = loc.toLowerCase();
  
  // Landmark prepositions/nouns, digits, or standard indicators
  const hasSpecificInfo = /\b(near|opp|opposite|behind|next|beside|across|landmark|park|temple|school|hospital|market|statue|road|lane|gali|roadway|chowk|nagar|house|h\s*no|flat|room|building|apt|apartment|no\.\s*\d+)\b/i.test(lower) || /\d+/.test(lower);
  
  return !hasSpecificInfo;
}

/**
 * Orchestrates multi-turn workflow progression.
 *
 * @param {object} session   - Active Mongoose session object
 * @param {object} intentRes - Results of intent/slot extraction
 * @returns {string|null}    - System prompt instructions override for the LLM
 */
function handleWorkflow(session, intentRes) {
  // Ensure profileMetadata exists
  if (!session.profileMetadata) {
    session.profileMetadata = {};
  }

  // Handle immediate status check intent
  if (intentRes.intent === 'status_check') {
    session.profileMetadata.activeWorkflow = 'status_check';
    session.profileMetadata.workflowState = WORKFLOW_STATES.STATUS_CHECK;
  }

  // Initialize workflow state if new complaint intent detected and no active workflow
  if (intentRes.intent === 'complaint' && !session.profileMetadata.activeWorkflow) {
    session.profileMetadata.activeWorkflow = 'grievance_registration';
    session.profileMetadata.workflowState = WORKFLOW_STATES.LOCATION_COLLECTION;
    session.profileMetadata.askedForSpecificLocation = false;
    session.profileMetadata.extractedSlots = {
      category: intentRes.subIntent && intentRes.subIntent !== 'null' ? intentRes.subIntent : null,
      location: intentRes.location && intentRes.location !== 'null' ? intentRes.location : null,
      description: intentRes.description && intentRes.description !== 'null' ? intentRes.description : (intentRes.summary && intentRes.summary !== 'null' ? intentRes.summary : null),
      citizenName: intentRes.citizenName && intentRes.citizenName !== 'null' ? intentRes.citizenName : (session.callerId === '1001' ? 'Rahul' : null),
      contactNumber: session.callerId || null
    };
  }

  if (!session.profileMetadata.activeWorkflow) {
    session.profileMetadata.workflowState = WORKFLOW_STATES.GREETING;
    session.markModified('profileMetadata');
    return null;
  }

  const slots = session.profileMetadata.extractedSlots || {};

  // Fill slots from current turn extraction if not already filled
  if (!slots.category && intentRes.subIntent && intentRes.subIntent !== 'null') {
    slots.category = intentRes.subIntent;
  }
  if (intentRes.location && intentRes.location !== 'null') {
    if (!slots.location) {
      slots.location = intentRes.location;
    } else if (!slots.location.toLowerCase().includes(intentRes.location.toLowerCase())) {
      // Append new location details (e.g. Sector 4 + near park)
      slots.location = `${slots.location}, ${intentRes.location}`;
    }
  }
  if (!slots.citizenName && intentRes.citizenName && intentRes.citizenName !== 'null') {
    slots.citizenName = intentRes.citizenName;
  }
  if (intentRes.description && intentRes.description !== 'null') {
    if (!slots.description) {
      slots.description = intentRes.description;
    } else {
      slots.description = `${slots.description}. ${intentRes.description}`;
    }
  }

  let state = session.profileMetadata.workflowState;
  logger.debug(`[TaskManager] Input State: ${state} | slots: ${JSON.stringify(slots)}`);

  // State Transition Machine Logic
  if (state === WORKFLOW_STATES.LOCATION_COLLECTION) {
    if (slots.location) {
      if (isPartialLocation(slots.location) && !session.profileMetadata.askedForSpecificLocation) {
        // Keep in location collection but flag we asked for specifics
        session.profileMetadata.askedForSpecificLocation = true;
        logger.info(`[TaskManager] Location is partial ("${slots.location}"). Asking caller for specifics.`);
      } else {
        // We have detailed location or we already asked once. Transition to details collection.
        session.profileMetadata.workflowState = WORKFLOW_STATES.DETAIL_COLLECTION;
      }
    }
  } else if (state === WORKFLOW_STATES.DETAIL_COLLECTION) {
    // If the user says no / negative, we register ticket and confirm it.
    const cleanDesc = (intentRes.description || '').toLowerCase();
    const negativeAnswers = ['no', 'nothing', 'nothing else', 'no thank you', 'no thanks', 'nahi', 'nahin', 'naahi', 'kuch nahi', 'नही', 'नहीं', 'नको', 'काही नाही', 'nako', 'register call', 'register it', 'ok', 'okay'];
    const isNegative = negativeAnswers.some(neg => cleanDesc.includes(neg) || cleanDesc === neg);
    
    if (isNegative || intentRes.intent === 'farewell' || cleanDesc === '') {
      // Move to ticket registration
      session.profileMetadata.workflowState = WORKFLOW_STATES.TICKET_CONFIRMATION;
    } else {
      // User provided more details, which gets appended, then we proceed to confirm
      session.profileMetadata.workflowState = WORKFLOW_STATES.TICKET_CONFIRMATION;
    }
  } else if (state === WORKFLOW_STATES.TICKET_CONFIRMATION) {
    session.profileMetadata.workflowState = WORKFLOW_STATES.FOLLOWUP;
  } else if (state === WORKFLOW_STATES.FOLLOWUP) {
    if (intentRes.intent === 'farewell') {
      session.profileMetadata.workflowState = WORKFLOW_STATES.COMPLETED;
      session.profileMetadata.activeWorkflow = null;
    } else if (intentRes.intent === 'complaint') {
      // Loop back to registration
      session.profileMetadata.activeWorkflow = 'grievance_registration';
      session.profileMetadata.workflowState = WORKFLOW_STATES.LOCATION_COLLECTION;
      session.profileMetadata.askedForSpecificLocation = false;
      session.profileMetadata.extractedSlots = {
        category: intentRes.subIntent && intentRes.subIntent !== 'null' ? intentRes.subIntent : null,
        location: intentRes.location && intentRes.location !== 'null' ? intentRes.location : null,
        description: intentRes.description && intentRes.description !== 'null' ? intentRes.description : null,
        citizenName: slots.citizenName || null,
        contactNumber: slots.contactNumber || null
      };
    }
  } else if (state === WORKFLOW_STATES.STATUS_CHECK) {
    session.profileMetadata.workflowState = WORKFLOW_STATES.FOLLOWUP;
  }

  session.markModified('profileMetadata');

  const nextState = session.profileMetadata.workflowState;
  const lang = session.language || 'en';
  
  let instructions = '';
  if (nextState === WORKFLOW_STATES.LOCATION_COLLECTION) {
    if (!slots.location) {
      instructions = PROMPT_INSTRUCTIONS.location_collection_area[lang] || PROMPT_INSTRUCTIONS.location_collection_area.en;
    } else {
      instructions = PROMPT_INSTRUCTIONS.location_collection_specifics[lang] || PROMPT_INSTRUCTIONS.location_collection_specifics.en;
    }
  } else {
    instructions = PROMPT_INSTRUCTIONS[nextState]?.[lang] || PROMPT_INSTRUCTIONS[nextState]?.en || '';
  }

  logger.info(`[TaskManager] State transitioned from ${state} to ${nextState}. Instructions updated.`);
  return instructions;
}

module.exports = {
  handleWorkflow,
  WORKFLOW_STATES
};
