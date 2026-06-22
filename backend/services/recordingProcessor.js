// ============================================================
// services/recordingProcessor.js — Call Recording Metadata Extractor
// ============================================================
// Parses finished .wav audio files directly to extract sizes,
// sample rates, channels, codec format, and exact durations.
// Does NOT require external binaries or third-party dependencies.
// ============================================================

'use strict';

const fs     = require('fs');
const path   = require('path');
const logger = require('./logger');

/**
 * Extracts metadata from a WAV call recording file.
 *
 * @param {string} filePath - Absolute path to the recording file on the host/container
 * @returns {Promise<object|null>} Metadata object to insert in MongoDB, or null on error
 */
async function processRecording(filePath) {
  try {
    if (!filePath) {
      logger.debug('No recording path provided for metadata processing');
      return null;
    }

    // Verify file exists on disk
    if (!fs.existsSync(filePath)) {
      logger.warn(`Recording file not found on disk: ${filePath}`);
      return null;
    }

    const stats = fs.statSync(filePath);
    const fileSize = stats.size;

    // Read the first 128 bytes (sufficient for standard RIFF WAV headers)
    const fd = fs.openSync(filePath, 'r');
    const headerBuffer = Buffer.alloc(128);
    fs.readSync(fd, headerBuffer, 0, 128, 0);
    fs.closeSync(fd);

    // Validate RIFF WAVE header signature
    const riffSig = headerBuffer.toString('ascii', 0, 4);
    const waveSig = headerBuffer.toString('ascii', 8, 12);

    if (riffSig !== 'RIFF' || waveSig !== 'WAVE') {
      logger.warn(`File ${filePath} is not a valid RIFF WAVE file`);
      return {
        fileSize,
        codec: 'UNKNOWN',
        channels: 1,
        sampleRate: 8000,
        bitRate: 64000,
        duration: 0,
        transcriptionStatus: 'none'
      };
    }

    // Traverse subchunks to extract format and data details
    let offset = 12; // Start after 'WAVE' descriptor
    let channels = 1;
    let sampleRate = 8000;
    let bitsPerSample = 16;
    let audioFormat = 1;
    let dataSize = 0;

    // Scan the header bytes
    while (offset < headerBuffer.length - 8) {
      const chunkId = headerBuffer.toString('ascii', offset, offset + 4).trim();
      const chunkSize = headerBuffer.readUInt32LE(offset + 4);

      if (chunkId === 'fmt') {
        audioFormat   = headerBuffer.readUInt16LE(offset + 8);
        channels      = headerBuffer.readUInt16LE(offset + 10);
        sampleRate    = headerBuffer.readUInt32LE(offset + 12);
        bitsPerSample = headerBuffer.readUInt16LE(offset + 22);
      } else if (chunkId === 'data') {
        dataSize = chunkSize;
        break; // Found the main audio payload chunk
      }

      // Move to next chunk: 8 bytes (chunk ID + chunk size field) + size of chunk payload
      offset += 8 + chunkSize;
    }

    // Map audioFormat ID to standard names
    // 1 = PCM (uncompressed), 6 = A-law, 7 = mu-law
    let codec = 'UNKNOWN';
    if (audioFormat === 1) {
      codec = 'PCM';
    } else if (audioFormat === 6) {
      codec = 'ALAW';
    } else if (audioFormat === 7) {
      codec = 'ULAW';
    } else if (audioFormat === 65534) {
      codec = 'EXTENSIBLE';
    }

    // If dataSize chunk was not located in the header block, estimate it
    if (dataSize === 0) {
      dataSize = fileSize - 44; // Default standard header size subtraction
    }

    // Calculate duration and bitrate
    const bytesPerSample = bitsPerSample / 8;
    const bytesPerSec = sampleRate * channels * bytesPerSample;
    const duration = bytesPerSec > 0 ? Math.round((dataSize / bytesPerSec) * 10) / 10 : 0;
    const bitRate = sampleRate * channels * bitsPerSample;

    logger.debug('Recording metadata extracted successfully', {
      filePath: path.basename(filePath),
      fileSize,
      codec,
      channels,
      sampleRate,
      duration
    });

    return {
      fileSize,
      codec,
      channels,
      sampleRate,
      bitRate,
      duration,
      transcriptionStatus: 'pending' // Initial status before Layer 2 transcription
    };

  } catch (err) {
    logger.error('Failed to process recording metadata', {
      error: err.message,
      filePath
    });
    return null;
  }
}

module.exports = { processRecording };
