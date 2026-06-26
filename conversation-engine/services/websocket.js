'use strict';

const socketIo = require('socket.io');
const logger = require('../utils/logger');

let io = null;

/**
 * Initializes the Socket.io server and hooks connection event listeners.
 * @param {import('http').Server} server 
 */
function init(server) {
  io = socketIo(server, {
    cors: {
      origin: '*', // Allow connections from any origin (e.g. Next.js server on different ports)
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket) => {
    logger.info(`[WebSocket] Client connected: ${socket.id}`);

    // Join room for a specific call session to watch its live transcription
    socket.on('join_session', (sessionId) => {
      socket.join(sessionId);
      logger.info(`[WebSocket] Client ${socket.id} joined session room: ${sessionId}`);
    });

    socket.on('leave_session', (sessionId) => {
      socket.leave(sessionId);
      logger.info(`[WebSocket] Client ${socket.id} left session room: ${sessionId}`);
    });

    // Join room for notifications
    socket.on('join_notifications', (userId) => {
      socket.join('notifications');
      if (userId) {
        socket.join(`notifications_${userId}`);
      }
      logger.info(`[WebSocket] Client ${socket.id} joined notification channels`);
    });

    socket.on('disconnect', () => {
      logger.info(`[WebSocket] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}

/**
 * Gets the current Socket.io instance.
 */
function getIO() {
  return io;
}

/**
 * Broadcasts an event to all connected dashboard users (e.g. 'call_started', 'call_ended').
 */
function broadcastCallUpdate(event, callData) {
  if (io) {
    logger.info(`[WebSocket] Broadcasting call update: ${event} for session ${callData.sessionId}`);
    io.emit(event, callData);
  }
}

/**
 * Sends a transcript update chunk to clients listening on a specific call sessionId.
 */
function broadcastTranscript(sessionId, transcriptData) {
  if (io) {
    io.to(sessionId).emit('transcript_update', transcriptData);
    // Also emit a general active calls update to the live dashboard
    io.emit('call_activity', { sessionId, ...transcriptData });
  }
}

/**
 * Dispatches a notification alert in real-time.
 */
function sendNotification(notification) {
  if (io) {
    logger.info(`[WebSocket] Sending real-time notification: ${notification.title}`);
    if (notification.userId) {
      io.to(`notifications_${notification.userId}`).emit('new_notification', notification);
    } else {
      io.to('notifications').emit('new_notification', notification);
    }
  }
}

module.exports = {
  init,
  getIO,
  broadcastCallUpdate,
  broadcastTranscript,
  sendNotification
};
