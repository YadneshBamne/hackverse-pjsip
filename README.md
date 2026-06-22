# AI Voice Calling Agent

A production-grade multilingual AI voice calling platform designed for grievance redressal, public service helplines, customer support, surveys, outreach campaigns, and intelligent call automation.

The system combines a Dockerized telephony infrastructure with real-time speech recognition, large language models, text-to-speech synthesis, conversation orchestration, ticket generation, escalation management, analytics, and multilingual support.

--------------------------------------------------------------------------------

## Architecture Overview

```text
                    ┌────────────────────┐
                    │   Citizen Caller   │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │   Asterisk PBX     │
                    │  SIP / RTP Layer   │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │        ARI         │
                    │  Call Controller   │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │ External Media RTP │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │  Faster Whisper    │
                    │ Speech To Text     │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │ Conversation Engine│
                    │      Node.js       │
                    └─────────┬──────────┘
                              │
          ┌───────────────────┼───────────────────┐
          │                   │                   │
          ▼                   ▼                   ▼
 ┌────────────────┐ ┌────────────────┐ ┌────────────────┐
 │  Grievance DB  │ │   Analytics    │ │ Human Escalate │
 │    MongoDB     │ │    MongoDB     │ │     Queue      │
 └────────────────┘ └────────────────┘ └────────────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │       Qwen         │
                    │   Local LLM Brain  │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │       Piper        │
                    │  Text To Speech    │
                    └─────────┬──────────┘
                              │
                              ▼
                    ┌────────────────────┐
                    │   Audio Playback   │
                    └────────────────────┘
```

--------------------------------------------------------------------------------

# Project Goals

The platform is designed to provide:

- Grievance Registration
- Public Service Information
- Citizen Assistance
- Customer Support Automation
- Survey Collection
- Outreach Campaigns
- Appointment Scheduling
- Ticket Generation
- Human Escalation
- Analytics & Reporting
- Multilingual Conversations

--------------------------------------------------------------------------------

# Core Components

## Layer 1 – Telephony Infrastructure

Responsible for call handling, media routing, recording, event tracking, and SIP communications.

### Components

| Component | Purpose |
|------------|------------|
| Asterisk PBX | SIP & RTP telephony |
| PJSIP | Endpoint registration |
| ARI | Call control |
| AMI | Event monitoring |
| MongoDB Atlas | Data persistence |
| Node.js Backend | Call orchestration |
| Queue System | Human escalation |
| Call Recording | WAV recording storage |

### Features

- SIP Registration
- RTP Audio Routing
- Internal Calling
- Queue Management
- Call Recording
- Outbound Call Origination
- Call Metadata Logging
- Health Monitoring
- Dockerized Deployment

--------------------------------------------------------------------------------

## Layer 2 – AI Intelligence Layer

Responsible for understanding callers, generating responses, extracting grievances, and orchestrating conversations.

### Components

| Component | Purpose |
|------------|------------|
| Faster Whisper | Speech Recognition |
| Qwen (Ollama) | Language Model |
| Piper | Speech Synthesis |
| Conversation Engine | Session Management |
| MongoDB | Transcript Storage |
| ARI External Media | Real-Time Audio Streaming |

### Features

- Real-Time Speech Recognition
- Dynamic Language Detection
- Grievance Extraction
- Intent Classification
- Human Escalation
- Ticket Generation
- Call Summaries
- Analytics Collection
- Multilingual Support

--------------------------------------------------------------------------------

# Supported Languages

| Language | Status |
|-----------|-----------|
| English | Supported |
| Hindi | Supported |
| Marathi | Supported |

The conversation engine automatically detects and adapts to the caller's language.

--------------------------------------------------------------------------------

# Call Flow

## AI Assisted Call

```text
Citizen Calls Extension 900
            │
            ▼
     Asterisk Answers
            │
            ▼
      ARI Stasis App
            │
            ▼
     RTP Audio Stream
            │
            ▼
     Faster Whisper
            │
            ▼
       Transcript
            │
            ▼
   Conversation Engine
            │
            ▼
      Qwen Response
            │
            ▼
      Piper Speech
            │
            ▼
     Audio Playback
            │
            ▼
        Caller
```

--------------------------------------------------------------------------------

# Grievance Processing Flow

```text
Caller Complaint
        │
        ▼
Speech Recognition
        │
        ▼
Intent Detection
        │
        ▼
Complaint Classification
        │
        ▼
Information Extraction
        │
        ▼
Ticket Generation
        │
        ▼
MongoDB Storage
        │
        ▼
Caller Confirmation
```

--------------------------------------------------------------------------------

# Human Escalation Flow

```text
Caller
   │
   ▼
AI Agent
   │
   ▼
Low Confidence
OR
Explicit Human Request
   │
   ▼
Queue 800
   │
   ▼
Agent 1001 / 1002
```

--------------------------------------------------------------------------------

# Database Collections

## Sessions

Stores:

- Caller Information
- Language
- Transcript History
- Intent History
- Escalation Information

## Grievances

Stores:

- Ticket ID
- Citizen Name
- Contact Number
- Category
- Description
- Location
- Department
- Priority
- Status

## Analytics

Stores:

- Call Counts
- Call Duration
- Escalation Metrics
- Language Distribution
- Category Distribution
- Sentiment Trends

--------------------------------------------------------------------------------

# Current Capabilities

## Telephony

- SIP Registration
- RTP Media Routing
- Call Recording
- Call Monitoring
- Queue Management
- Outbound Calling
- Health Monitoring

## AI

- Real-Time STT
- LLM Based Responses
- TTS Playback
- Intent Detection
- Complaint Extraction
- Ticket Creation
- Language Detection
- Escalation Handling

## Analytics

- Call Tracking
- Session Logging
- Transcript Storage
- Grievance Analytics
- Language Analytics

--------------------------------------------------------------------------------

# Technology Stack

## Telephony

- Asterisk 20
- PJSIP
- ARI
- AMI

## Backend

- Node.js
- Express.js

## AI

- Faster Whisper
- Ollama
- Qwen
- Piper

## Database

- MongoDB Atlas

## Deployment

- Docker
- Docker Compose

--------------------------------------------------------------------------------

# Project Structure

```text
ai-voice-calling-agent/

├── asterisk/
│   ├── extensions.conf
│   ├── pjsip.conf
│   ├── ari.conf
│   ├── manager.conf
│   └── queues.conf
│
├── backend/
│   ├── routes/
│   ├── services/
│   ├── models/
│   └── server.js
│
├── ai/
│   ├── whisper/
│   ├── piper/
│   ├── conversation-engine/
│   └── ollama/
│
├── recordings/
│
├── docker-compose.yml
│
└── README.md
```

--------------------------------------------------------------------------------

# Future Enhancements

- Streaming Transcription
- Barge-In Support
- Retrieval Augmented Generation (RAG)
- Cross-Call Memory
- Sentiment Analysis
- Smart Callback Scheduling
- Outbound Campaign Engine
- Dashboard & Reporting Portal
- WhatsApp Integration
- SMS Notifications
- SLA Tracking
- Voice Biometrics

--------------------------------------------------------------------------------

# License

This project is intended for educational, research, hackathon, and enterprise AI voice automation use cases.

All AI components are built using open-source technologies and are designed to be self-hosted.
