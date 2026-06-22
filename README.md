# 🤖 AI Voice Calling Agent — Layer 1: Telephony Infrastructure

> **Production-grade Dockerized VoIP system** with Asterisk PBX, MongoDB, and Node.js backend.
> Supports two-way SIP calls, real-time event processing, call recording, and MongoDB logging.

---

## 📚 Table of Contents

1. [Telephony Fundamentals](#-section-1-telephony-fundamentals)
2. [Architecture Overview](#-architecture-overview)
3. [Project Structure](#-project-structure)
4. [Quick Start](#-quick-start)
5. [Docker Architecture](#-section-2-docker-architecture)
6. [Asterisk / PJSIP Setup](#-section-3-asterisk--pjsip-setup)
7. [Dialplan Explained](#-section-4-dialplan-explained)
8. [AMI Configuration](#-section-5-ami-configuration)
9. [Node.js Backend](#-section-6-nodejs-backend)
10. [Database Schema](#-section-7-database-schema)
11. [SIP Client Setup (MicroSIP)](#-section-8-sip-client-setup-microsip)
12. [Verification Commands](#-section-9-verification-commands)
13. [Debugging Guide](#-section-10-debugging-guide)
14. [Final Acceptance Test](#-section-11-final-acceptance-test)
15. [Layer 2 Preparation](#-section-12-layer-2-preparation)

---

## 📡 Section 1: Telephony Fundamentals

### What is SIP?

**SIP (Session Initiation Protocol)** is a text-based signaling protocol (RFC 3261) used to:
- **Set up** voice/video calls
- **Tear down** calls
- **Negotiate** call parameters (codecs, ports, capabilities)

> SIP does NOT carry voice audio. It only manages call setup/teardown — like a phone dialer.

```
Phone A                    Asterisk                   Phone B
  │                           │                           │
  │──── INVITE ──────────────►│                           │
  │                           │──── INVITE ──────────────►│
  │                           │◄─── 180 Ringing ──────────│
  │◄─── 180 Ringing ──────────│                           │
  │                           │◄─── 200 OK (Answer) ──────│
  │◄─── 200 OK ───────────────│                           │
  │──── ACK ─────────────────►│──── ACK ─────────────────►│
  │                           │                           │
  │◄══════════ RTP Audio (both directions) ═══════════════│
  │                           │                           │
  │──── BYE ─────────────────►│──── BYE ─────────────────►│
  │◄─── 200 OK ───────────────│◄─── 200 OK ───────────────│
```

### What is RTP?

**RTP (Real-time Transport Protocol)** carries the actual **voice audio** between endpoints.

- Runs over **UDP** (low latency, acceptable for voice)
- Each call uses two ports: **even** (audio) + **odd** (RTCP control)
- Our range: **10000–10100 UDP** (configured in `rtp.conf`)

```
Phone 1001                                        Phone 1002
    │                   Asterisk                      │
    │◄────── RTP audio UDP:10000 ──────────────────────│
    │──────── RTP audio UDP:10002 ────────────────────►│
    │◄────── RTCP control UDP:10001 ───────────────────│
    │──────── RTCP control UDP:10003 ────────────────►│
```

### What is Asterisk?

**Asterisk** is an open-source **PBX (Private Branch Exchange)**. It:
- Handles SIP registration from softphones
- Routes calls according to your **dialplan** (extensions.conf)
- Records calls (MixMonitor)
- Provides the **AMI** interface for external control
- Bridges audio between call legs

### What is a PBX?

A **PBX** is a telephone switching system that connects internal extensions to each other and to the outside world. Think of it as a "smart phone switchboard":

```
[Phone 1001] ─────┐
                  ├──── PBX (Asterisk) ────── [PSTN/Internet]
[Phone 1002] ─────┘
```

### What is a SIP Endpoint?

A **SIP Endpoint** is any device that speaks SIP — a softphone (MicroSIP), a desk phone, a WebRTC browser client, or an AI agent. In `pjsip.conf`, each endpoint is an `[object]` with `type=endpoint`.

### What is PJSIP?

**PJSIP** (chan_pjsip) is Asterisk's **modern SIP stack**, replacing the older `chan_sip` module. It uses four object types:

| Object | Purpose |
|--------|---------|
| `transport` | HOW Asterisk listens (UDP/TCP/TLS + port) |
| `auth` | WHO can connect (username + password) |
| `aor` | WHERE the device is registered (contact addresses) |
| `endpoint` | ALL OTHER settings (codecs, NAT, context) |

### What is AMI?

**AMI (Asterisk Manager Interface)** is a TCP-based control interface on port **5038**. It lets external applications:
- **Receive events**: `Newchannel`, `Dial`, `Bridge`, `Hangup`, `CDR`
- **Send commands**: `Originate` (place calls), `Hangup`, `Redirect`

The Node.js backend connects to AMI to listen for call events and save them to MongoDB.

### What is ARI?

**ARI (Asterisk REST Interface)** is a newer, more powerful REST+WebSocket interface. We use AMI in Layer 1 for simplicity. ARI will be added in Layer 2 for AI call control.

### What is a Dialplan?

The **dialplan** (`extensions.conf`) is Asterisk's call routing logic. It defines what happens when a phone dials a number:

```
Extension 1002, Priority 1:  Log the call
Extension 1002, Priority 2:  Start recording
Extension 1002, Priority 3:  Dial phone 1002
Extension 1002, Priority 4:  Hangup
```

### What is a Context?

A **context** is a named group of dialplan rules. Phones are assigned to a context in `pjsip.conf` via `context=internal`. Calls from that phone only follow rules in `[internal]`.

### What is a Transport?

A **transport** defines the network socket Asterisk uses for SIP signaling (UDP port 5060 in our case).

### What is NAT Traversal?

**NAT (Network Address Translation)** is what routers do to share one public IP among many private devices. NAT breaks SIP because:

1. Phone advertises its **private IP** (192.168.1.5) in SIP headers
2. Asterisk receives packet from **different IP** (router's NAT IP)
3. Asterisk tries to send audio back to 192.168.1.5 — **fails!**

**Fix**: Set `direct_media=no` + `rtp_symmetric=yes` + `force_rport=yes` in `pjsip.conf`.

### What causes one-way audio?

| Cause | Fix |
|-------|-----|
| `direct_media=yes` with NAT | Set `direct_media=no` |
| Wrong RTP IP in SDP | Set `rtp_symmetric=yes` |
| Firewall blocking UDP 10000-10100 | Open RTP port range |
| Phone behind double-NAT | Use STUN server |

### What causes failed registration?

| Cause | Fix |
|-------|-----|
| Wrong username/password | Check `auth_type=userpass`, username/password in `pjsip.conf` |
| Wrong SIP domain | Point MicroSIP to `localhost` or `127.0.0.1:5060` |
| Port not exposed | Check `docker-compose.yml` ports section |
| Module not loaded | Check `chan_pjsip.so` is loaded |

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     Windows 11 Host                             │
│                                                                 │
│  ┌─────────────┐                           ┌─────────────────┐  │
│  │  MicroSIP   │                           │   MicroSIP      │  │
│  │   1001      │                           │     1002        │  │
│  └──────┬──────┘                           └────────┬────────┘  │
│         │ SIP UDP:5060                              │ SIP        │
│         │ RTP UDP:10000-10100                       │            │
└─────────┼──────────────────────────────────────────┼────────────┘
          │                                          │
          ▼     Docker Network: voip-net (172.20.0.0/24)
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  ┌──────────────────────┐    TCP:5038    ┌───────────────────┐  │
│  │   Asterisk PBX       │◄──────────────►│  Node.js Backend  │  │
│  │   172.20.0.10        │   AMI Events   │  172.20.0.30:3000 │  │
│  │                      │                │                   │  │
│  │  ┌────────────────┐  │                │  ┌─────────────┐  │  │
│  │  │ PJSIP Stack    │  │                │  │ AMI Service │  │  │
│  │  │ port 5060 UDP  │  │                │  │   Listener  │  │  │
│  │  └────────────────┘  │                │  └──────┬──────┘  │  │
│  │  ┌────────────────┐  │                │         │         │  │
│  │  │ Dialplan       │  │                │  ┌──────▼──────┐  │  │
│  │  │ extensions.conf│  │                │  │ Express API │  │  │
│  │  └────────────────┘  │                │  │  :3000      │  │  │
│  │  ┌────────────────┐  │                │  └──────┬──────┘  │  │
│  │  │ MixMonitor     │  │                └─────────┼─────────┘  │
│  │  │ /data/recordin │  │                          │            │
│  │  └────────────────┘  │              ┌───────────▼───────────┐ │
│  └──────────────────────┘              │  MongoDB              │ │
│                                        │  172.20.0.20:27017   │ │
│  ┌────────────────────────────────────►│  db: ai_calling      │ │
│  │  Named Volume: recordings           │  col: calls          │ │
│  └────────────────────────────────────►└───────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## 📁 Project Structure

```
ai-calling-agent/  (c:\hackverse-sip)
│
├── docker-compose.yml          # Orchestrates all 3 containers
├── .env                        # Environment variables (secrets)
│
├── asterisk/
│   ├── pjsip.conf              # PJSIP: transports, endpoints, auth, AOR
│   ├── extensions.conf         # Dialplan: call routing + recording
│   ├── manager.conf            # AMI: admin user, permissions, port
│   ├── modules.conf            # Module loading (disable chan_sip!)
│   └── rtp.conf                # RTP port range and timeouts
│
├── backend/
│   ├── Dockerfile              # Node.js Alpine container
│   ├── package.json            # Dependencies
│   ├── server.js               # Main entry point
│   ├── models/
│   │   └── Call.js             # MongoDB Mongoose schema
│   ├── routes/
│   │   ├── calls.js            # REST API: CRUD + originate
│   │   └── health.js           # Health check endpoints
│   └── services/
│       ├── logger.js           # Winston structured logger
│       ├── database.js         # MongoDB connection with retry
│       └── ami.js              # AMI event listener + call tracker
│
├── data/
│   ├── mongo/init/01-init.js   # MongoDB seed script (runs once)
│   └── recordings/             # WAV recording files (Docker volume)
│
└── README.md                   # This file
```

---

## 🚀 Quick Start

### Prerequisites

- Windows 11 with Docker Desktop running
- Git installed
- At least 4GB RAM available to Docker

### Step 1: Clone / Navigate to project

```powershell
cd c:\hackverse-sip
```

### Step 2: Start all containers

```powershell
docker-compose up -d --build
```

**Expected output:**
```
[+] Building 12.3s (10/10) FINISHED
[+] Running 3/3
 ✔ Container mongo     Started
 ✔ Container asterisk  Started
 ✔ Container backend   Started
```

### Step 3: Verify all containers are healthy

```powershell
docker-compose ps
```

**Expected output:**
```
NAME       IMAGE                    STATUS
asterisk   andrius/asterisk:latest  Up (healthy)
mongo      mongo:7.0                Up (healthy)
backend    ai-calling-agent-backend Up (healthy)
```

### Step 4: Install and configure MicroSIP

See [Section 8](#-section-8-sip-client-setup-microsip) below.

### Step 5: Make a test call

- Open MicroSIP for account 1001
- Dial `1002`
- Answer on 1002's MicroSIP window
- Talk, then hang up

---

## 🐳 Section 2: Docker Architecture

### Container Summary

| Container | Image | IP | Ports |
|-----------|-------|----|-------|
| `asterisk` | andrius/asterisk:latest | 172.20.0.10 | 5060/udp, 5060/tcp, 5038/tcp, 10000-10100/udp |
| `mongo` | mongo:7.0 | 172.20.0.20 | 27017/tcp |
| `backend` | (built locally) | 172.20.0.30 | 3000/tcp |

### Essential Commands

```powershell
# Start all containers (build if needed)
docker-compose up -d --build

# Stop all containers (keep data)
docker-compose down

# Stop and DELETE all volumes (WIPES DATABASE AND RECORDINGS)
docker-compose down -v

# Rebuild a single service (e.g., backend code changed)
docker-compose up -d --build backend

# View live logs for all containers
docker-compose logs -f

# View logs for a specific container
docker-compose logs -f asterisk
docker-compose logs -f backend
docker-compose logs -f mongo

# Restart a single container
docker-compose restart asterisk

# Shell into a running container
docker exec -it asterisk /bin/bash
docker exec -it backend sh
docker exec -it mongo mongosh

# View resource usage
docker stats

# Inspect the Docker network
docker network inspect ai-calling-agent_voip-net

# List volumes
docker volume ls | findstr ai-calling-agent
```

### Port Reference

| Port | Protocol | Service | Purpose |
|------|----------|---------|---------|
| 5060 | UDP | Asterisk | SIP signaling (register, invite, bye) |
| 5060 | TCP | Asterisk | SIP over TCP |
| 5038 | TCP | Asterisk | AMI (Manager Interface) |
| 10000-10100 | UDP | Asterisk | RTP voice audio |
| 27017 | TCP | MongoDB | Database (MongoDB Compass) |
| 3000 | TCP | Backend | REST API |

---

## ☎️ Section 3: Asterisk / PJSIP Setup

The PJSIP configuration uses a **4-object model** per extension:

```
[transport-udp]     — defines the listening socket (done once)
     │
[auth_1001]         — username + password
     │
[aor_1001]          — registration address / max contacts
     │
[1001]              — the endpoint (codecs, NAT settings, context)
```

### Key Settings Explained

| Setting | Value | Why |
|---------|-------|-----|
| `direct_media=no` | Prevents one-way audio in Docker/NAT |
| `rtp_symmetric=yes` | Sends RTP to where we received it from |
| `force_rport=yes` | Uses observed port (not self-reported) |
| `rewrite_contact=yes` | Fixes contact address for NAT clients |
| `allow=!all` then `allow=ulaw` | Deny all codecs first, then allow specific ones |

### Reload PJSIP after config changes

```bash
# Inside asterisk container
docker exec -it asterisk asterisk -rx "module reload res_pjsip.so"
docker exec -it asterisk asterisk -rx "pjsip reload"
```

---

## 📞 Section 4: Dialplan Explained

The dialplan in `extensions.conf` follows this flow when 1001 calls 1002:

```
exten => 1002, 1,  NoOp(log the call)
exten => 1002, 2,  NoOp(log caller/callee info)
exten => 1002, 3,  Verbose(verbose log entry)
exten => 1002, 4,  Set(RECORD_FILE=...)      ← compute filename
exten => 1002, 5,  NoOp(log filename)
exten => 1002, 6,  MixMonitor(file.wav,b,)   ← start recording BOTH sides
exten => 1002, 7,  Set(CDR(recordingpath)=)  ← store in CDR
exten => 1002, 8,  Set(CDR(caller_ext)=)
exten => 1002, 9,  Set(CDR(callee_ext)=)
exten => 1002,10,  Dial(PJSIP/1002,30,rTt)  ← ring 1002 for 30s
exten => 1002,11,  NoOp(dial status)
exten => 1002,12,  GotoIf(unavail?)          ← handle not registered
exten => 1002,13,  GotoIf(noanswer?)         ← handle no answer
exten => 1002,14,  StopMixMonitor()          ← stop recording
exten => 1002,15,  Hangup()
```

### Key Applications

| Application | Purpose |
|-------------|---------|
| `NoOp(msg)` | Log message to console/verbose (no operation) |
| `Verbose(n, msg)` | Log at verbose level n |
| `Set(VAR=val)` | Set a channel variable |
| `MixMonitor(file,opts)` | Record BOTH legs of a call to a file |
| `StopMixMonitor()` | Stop recording |
| `Dial(PJSIP/1002, timeout, opts)` | Ring extension 1002 |
| `GotoIf(cond?label)` | Conditional branch |
| `Playback(filename)` | Play a sound file |
| `Hangup(cause)` | Terminate call with cause code |

---

## 🔌 Section 5: AMI Configuration

AMI is enabled in `manager.conf`. The Node.js backend connects as user `admin`:

```
TCP connection on port 5038
  Node.js → sends: Action: Login\nUsername: admin\nSecret: amiSecret2024!\n\n
  Asterisk → sends: Response: Success\n\n
  Asterisk → sends: Event: Newchannel\n...\n\n
              Event: DialBegin\n...\n\n
              Event: BridgeEnter\n...\n\n
              Event: Hangup\n...\n\n
              Event: Cdr\n...\n\n
```

### Test AMI Manually

```powershell
# Connect to AMI with telnet (must be in WSL or use netcat)
# From inside a Docker container:
docker exec -it backend sh -c "wget -qO- --timeout=3 http://asterisk:5038/ || true"

# Or connect directly:
docker exec -it asterisk asterisk -rx "manager show users"
docker exec -it asterisk asterisk -rx "manager show connected"
```

---

## 🖥️ Section 6: Node.js Backend

### Service Architecture

```
server.js
    │
    ├── connectDB() ─── database.js ─── mongoose ─── MongoDB:27017
    │
    ├── createAMI()  ─── ami.js ─── asterisk-manager ─── Asterisk:5038
    │        │
    │        └── Event listeners:
    │               Newchannel → create in-memory state
    │               DialBegin  → update status to "ringing"
    │               BridgeEnter→ update status to "answered"
    │               VarSet     → capture recording path
    │               Hangup     → save to MongoDB
    │               Cdr        → update billing seconds
    │
    └── app.listen(:3000) ─── Express routes:
            /             → welcome JSON
            /health       → liveness probe
            /health/deep  → readiness probe
            /api/calls    → CRUD + stats + originate
```

### API Reference

```powershell
# List all calls
curl http://localhost:3000/api/calls

# Get call statistics
curl http://localhost:3000/api/calls/stats

# Get active calls (in-progress)
curl http://localhost:3000/api/calls/active

# Get calls for extension 1001
curl http://localhost:3000/api/calls/ext/1001

# Originate (place) a call: 1001 calls 1002
curl -X POST http://localhost:3000/api/calls/originate `
  -H "Content-Type: application/json" `
  -d "{\"caller\": \"1001\", \"callee\": \"1002\"}"

# Health check
curl http://localhost:3000/health
curl http://localhost:3000/health/deep
```

---

## 💾 Section 7: Database Schema

### Call Document Structure

```javascript
{
  // Identity
  _id:            ObjectId,          // MongoDB auto-generated ID
  channel:        "PJSIP/1001-00000001",
  uniqueid:       "ast-1718700000.1",

  // Parties
  caller:         "1001",            // Who called
  callee:         "1002",            // Who was called

  // Timestamps
  startTime:      ISODate,           // When channel was created
  answeredAt:     ISODate | null,    // When callee picked up
  endTime:        ISODate | null,    // When call ended

  // Duration
  duration:       150,               // Seconds (includes ring time)
  billingSeconds: 145,               // Talk time only (answered → hangup)

  // Outcome
  status:         "completed",       // Enum: see models/Call.js
  hangupCause:    16,                // Q.850 cause code
  hangupText:     "Normal Clearing",

  // Recording
  recordingPath:  "/data/recordings/call_1002_20240618-150000.wav",
  disposition:    "ANSWERED",        // Asterisk CDR disposition

  // Layer 2 AI placeholders (null in Layer 1)
  aiTranscript:  null,
  aiSummary:     null,
  aiSentiment:   null,
  aiMetadata:    null,

  // Auto-timestamps
  createdAt:      ISODate,
  updatedAt:      ISODate
}
```

### MongoDB Queries (Reference)

```javascript
// Connect to MongoDB inside container
docker exec -it mongo mongosh -u admin -p mongoSecure2024! --authenticationDatabase admin

// Switch to app database
use ai_calling

// List all calls
db.calls.find({}).pretty()

// Find completed calls
db.calls.find({ status: "completed" }).sort({ startTime: -1 })

// Find calls by extension 1001
db.calls.find({ $or: [{ caller: "1001" }, { callee: "1001" }] })

// Call statistics
db.calls.aggregate([
  { $group: {
    _id: "$status",
    count: { $sum: 1 },
    avgDuration: { $avg: "$duration" }
  }}
])

// Count total calls
db.calls.countDocuments()

// Find calls with recordings
db.calls.find({ recordingPath: { $ne: null } })
```

---

## 📱 Section 8: SIP Client Setup (MicroSIP)

### Install MicroSIP

1. Download from: https://www.microsip.org/downloads
2. Install with default settings
3. Open MicroSIP

### Configure Account 1001

1. Click **☰ Menu** → **Add Account**
2. Fill in the following:

| Field | Value | Explanation |
|-------|-------|-------------|
| **Account name** | `Extension 1001` | Display label only |
| **SIP server** | `127.0.0.1` | Localhost (Docker exposes port 5060) |
| **SIP server port** | `5060` | SIP UDP port |
| **Username** | `1001` | Must match `username=1001` in pjsip.conf |
| **Domain** | `127.0.0.1` | Same as SIP server |
| **Password** | `1001pass` | Must match `password=1001pass` in pjsip.conf |
| **Display name** | `User 1001` | Shown on caller ID |
| **Transport** | `UDP` | Matches `transport-udp` in pjsip.conf |

3. Click **Save**
4. MicroSIP shows **green icon** = registered ✅

### Configure Account 1002

1. Open a **second MicroSIP window** (right-click taskbar → "Open new window") OR install MicroSIP on a second machine
2. Add account with:

| Field | Value |
|-------|-------|
| **Account name** | `Extension 1002` |
| **SIP server** | `127.0.0.1` |
| **SIP server port** | `5060` |
| **Username** | `1002` |
| **Domain** | `127.0.0.1` |
| **Password** | `1002pass` |
| **Display name** | `User 1002` |
| **Transport** | `UDP` |

### Audio Codecs (MicroSIP Settings)

Go to **☰ → Settings → Codecs**:
- ✅ Enable: **PCMU (G.711 μ-law)** — highest priority
- ✅ Enable: **PCMA (G.711 A-law)**
- ✅ Enable: **GSM**
- ❌ Disable: Opus (if causing issues)

### Troubleshoot Registration

If MicroSIP shows "Registration Failed":
1. Check Docker is running: `docker-compose ps`
2. Check Asterisk logs: `docker-compose logs asterisk`
3. Check Windows Firewall isn't blocking UDP 5060
4. Verify credentials match `pjsip.conf` exactly

---

## ✅ Section 9: Verification Commands

### Check SIP Registrations

```powershell
# See all registered endpoints
docker exec -it asterisk asterisk -rx "pjsip show endpoints"

# Expected output:
# Endpoint:  1001  Not in use  0 of inf
# Contact:   1001/sip:1001@192.168.x.x:port   Unknown  nan
# Endpoint:  1002  Not in use  0 of inf
# Contact:   1002/sip:1002@192.168.x.x:port   Unknown  nan

# See AOR registrations
docker exec -it asterisk asterisk -rx "pjsip show aors"

# See registrations detail
docker exec -it asterisk asterisk -rx "pjsip show registrations"

# Show contacts (devices actually registered)
docker exec -it asterisk asterisk -rx "pjsip show contacts"
```

### Check Active Channels

```powershell
# Show currently active call channels
docker exec -it asterisk asterisk -rx "core show channels"

# Expected when idle:
# Channel              Location             State   Application
# 0 active channels
# 0 active calls

# Expected during a call:
# PJSIP/1001-00000001  1002@internal:1      Up      AppDial
# PJSIP/1002-00000002  s@internal:1         Up      Dial
# 2 active channels
# 1 active calls
```

### Check Recordings

```powershell
# List recording files
docker exec -it asterisk ls -la /data/recordings/

# Expected after a completed call:
# -rw-r--r-- 1 asterisk asterisk 144000 Jun 18 15:30 call_1002_20240618-153000.wav

# Get file sizes
docker exec -it asterisk ls -lah /data/recordings/*.wav
```

### Check MongoDB Logs

```powershell
# Connect to MongoDB and query
docker exec -it mongo mongosh -u admin -p mongoSecure2024! --authenticationDatabase admin ai_calling --eval "db.calls.find({}).sort({startTime:-1}).limit(5).pretty()"

# Count total call records
docker exec -it mongo mongosh -u admin -p mongoSecure2024! --authenticationDatabase admin ai_calling --eval "db.calls.countDocuments()"

# Find latest call
docker exec -it mongo mongosh -u admin -p mongoSecure2024! --authenticationDatabase admin ai_calling --eval "db.calls.findOne({},{},{sort:{startTime:-1}})"
```

### Check Node.js Backend Logs

```powershell
# Live backend logs
docker-compose logs -f backend

# Expected on startup:
# ╔════════════════════════════════════════╗
# ║   AI Calling Agent Backend Starting    ║
# ╚════════════════════════════════════════╝
# ✅ MongoDB connected successfully
# ✅ AMI service initialized
# ✅ Express API server listening on port 3000

# Expected on call:
# 📞 New channel created { channel: 'PJSIP/1001-00000001', caller: '1001', callee: '1002' }
# 🔔 Dial started (ringing)
# ✅ Call bridged (both parties connected)
# 📴 Call ended { duration: '45s', status: 'completed' }
# 💾 Call record saved to MongoDB
```

### Check AMI Connection

```powershell
# Check AMI users configured
docker exec -it asterisk asterisk -rx "manager show users"

# Check who is connected to AMI
docker exec -it asterisk asterisk -rx "manager show connected"

# Expected:
# Username         IP Address       Time                    Perms
# admin            172.20.0.30      Jun 18 15:00:00         ReadWrite
```

### Check Docker Logs

```powershell
# All containers
docker-compose logs --tail=50

# Individual containers
docker-compose logs --tail=100 asterisk
docker-compose logs --tail=100 backend
docker-compose logs --tail=100 mongo

# Follow real-time
docker-compose logs -f --tail=20
```

### API Verification

```powershell
# Health check
curl http://localhost:3000/health

# Deep health (checks DB + AMI)
curl http://localhost:3000/health/deep

# List calls
curl http://localhost:3000/api/calls

# Call statistics
curl http://localhost:3000/api/calls/stats

# Active calls
curl http://localhost:3000/api/calls/active
```

---

## 🔧 Section 10: Debugging Guide

### Extension Not Registering

```powershell
# Step 1: Check Asterisk is running
docker-compose ps

# Step 2: Check PJSIP stack loaded
docker exec -it asterisk asterisk -rx "module show like pjsip"

# Step 3: Check SIP port is listening
docker exec -it asterisk netstat -anup | findstr 5060
# or:
netstat -an | findstr 5060  # On Windows host

# Step 4: Enable PJSIP debug logging
docker exec -it asterisk asterisk -rx "pjsip set logger on"
docker exec -it asterisk asterisk -rx "core set verbose 5"

# Step 5: Watch for REGISTER attempts
docker exec -it asterisk asterisk -rx "core set debug 3"
docker-compose logs -f asterisk

# Step 6: Test with Asterisk CLI
docker exec -it asterisk asterisk -rx "pjsip show endpoint 1001"
```

### Authentication Failure (403 Forbidden)

```powershell
# Check auth object
docker exec -it asterisk asterisk -rx "pjsip show auth auth_1001"

# Verify password in pjsip.conf matches MicroSIP
# pjsip.conf: password=1001pass
# MicroSIP:   password field = 1001pass  (must be identical)

# Re-read PJSIP config without restart
docker exec -it asterisk asterisk -rx "pjsip reload"
```

### RTP Audio Failure / One-Way Audio

```powershell
# Step 1: Check RTP port range is published
docker-compose ps  # ports column should show 10000-10100/udp

# Step 2: Check Windows Firewall
# Open Windows Security → Firewall → Advanced Settings
# Ensure UDP 10000-10100 INBOUND is allowed

# Step 3: Enable RTP debug in Asterisk
docker exec -it asterisk asterisk -rx "rtp set debug on"

# Step 4: Check direct_media=no is set in pjsip.conf
grep direct_media asterisk/pjsip.conf

# Step 5: Check RTCP stats
docker exec -it asterisk asterisk -rx "rtcp show stats"
```

### No Audio at All

```powershell
# Check codec negotiation
docker exec -it asterisk asterisk -rx "core show translation"

# Check loaded codec modules
docker exec -it asterisk asterisk -rx "module show like codec"

# Force reload codecs
docker exec -it asterisk asterisk -rx "module reload codec_ulaw.so"
docker exec -it asterisk asterisk -rx "module reload codec_alaw.so"
```

### Call Drops Immediately

```powershell
# Check for codec mismatch
docker exec -it asterisk asterisk -rx "core show channel PJSIP/1001-00000001"

# Check dialplan errors
docker exec -it asterisk asterisk -rx "dialplan show internal"

# Check for application errors
docker-compose logs asterisk | Select-String "ERROR"
```

### Docker Network Issues

```powershell
# Inspect network
docker network inspect ai-calling-agent_voip-net

# Check container IPs
docker inspect asterisk  | Select-String "IPAddress"
docker inspect mongo     | Select-String "IPAddress"
docker inspect backend   | Select-String "IPAddress"

# Test connectivity between containers
docker exec -it backend ping -c 3 asterisk
docker exec -it backend ping -c 3 mongo

# Test AMI port from backend
docker exec -it backend wget -qO- telnet://asterisk:5038 --timeout=3 || echo "port check done"
```

### MongoDB Issues

```powershell
# Check MongoDB is running
docker-compose ps mongo

# Check MongoDB logs
docker-compose logs mongo

# Connect directly
docker exec -it mongo mongosh -u admin -p mongoSecure2024! --authenticationDatabase admin

# Test from backend container
docker exec -it backend node -e "
const mongoose = require('mongoose');
mongoose.connect(process.env.MONGO_URI).then(() => {
  console.log('Connected!');
  process.exit(0);
}).catch(err => {
  console.error('Failed:', err.message);
  process.exit(1);
});
"
```

### AMI Issues

```powershell
# Check AMI is enabled
docker exec -it asterisk asterisk -rx "manager show settings"

# Check AMI port is open
docker exec -it asterisk netstat -antp | Select-String 5038

# Manually test AMI login (from backend container)
docker exec -it backend sh -c "
echo -e 'Action: Login\r\nUsername: admin\r\nSecret: amiSecret2024!\r\n\r\n' | nc asterisk 5038
"

# Check AMI users
docker exec -it asterisk asterisk -rx "manager show users"

# Check connected AMI sessions
docker exec -it asterisk asterisk -rx "manager show connected"
```

### Port Conflicts

```powershell
# Check what's using port 5060 on the HOST
netstat -ano | findstr :5060

# Check port 5038
netstat -ano | findstr :5038

# If a process is using these ports, kill it or change port in .env and docker-compose.yml
```

### Firewall Issues (Windows)

```powershell
# Open PowerShell as Administrator

# Allow SIP (UDP 5060)
netsh advfirewall firewall add rule name="Asterisk SIP UDP" dir=in action=allow protocol=UDP localport=5060

# Allow RTP range
netsh advfirewall firewall add rule name="Asterisk RTP" dir=in action=allow protocol=UDP localport=10000-10100

# Allow AMI
netsh advfirewall firewall add rule name="Asterisk AMI" dir=in action=allow protocol=TCP localport=5038

# Allow backend API
netsh advfirewall firewall add rule name="AI Agent Backend" dir=in action=allow protocol=TCP localport=3000

# Verify rules
netsh advfirewall firewall show rule name="Asterisk SIP UDP"
```

---

## 🧪 Section 11: Final Acceptance Test

### Pre-flight Checklist

```powershell
# 1. Start all containers
docker-compose up -d --build

# 2. Wait 30 seconds for health checks
Start-Sleep -Seconds 30

# 3. Verify all healthy
docker-compose ps
# Expected: All three containers show "Up (healthy)"
```

### Step-by-Step Test Procedure

**STEP 1 — Start containers**

```powershell
docker-compose up -d
docker-compose ps
```
✅ Expected: `asterisk Up (healthy)`, `mongo Up (healthy)`, `backend Up (healthy)`

---

**STEP 2 — Register 1001**

1. Open MicroSIP
2. Add account for 1001 (see Section 8)
3. Watch for green registration icon

Verify in Asterisk:
```powershell
docker exec -it asterisk asterisk -rx "pjsip show contacts"
```
✅ Expected: `1001/sip:1001@...  Avail  X ms`

---

**STEP 3 — Register 1002**

1. Open second MicroSIP instance
2. Add account for 1002
3. Watch for green registration icon

Verify:
```powershell
docker exec -it asterisk asterisk -rx "pjsip show contacts"
```
✅ Expected: Both `1001` and `1002` contacts show `Avail`

---

**STEP 4 — Call 1002 from 1001**

1. In 1001's MicroSIP, dial `1002`
2. 1002's MicroSIP should ring

Verify in Asterisk CLI (open separate terminal):
```powershell
docker exec -it asterisk asterisk -rx "core show channels"
```
✅ Expected:
```
PJSIP/1001-xxxxxxxx   1002@internal:1    Up  AppDial
PJSIP/1002-xxxxxxxx   s@internal:1       Up  Dial
2 active channels, 1 active call
```

---

**STEP 5 — Answer the call**

1. Click "Answer" in 1002's MicroSIP
2. Both phones are now in a bridge

Verify:
```powershell
docker exec -it asterisk asterisk -rx "core show channels"
```
✅ Expected: 2 channels, status changes to `Up`

---

**STEP 6 — Speak both directions**

1. Speak into mic on 1001 — 1002 should hear it
2. Speak from 1002 — 1001 should hear it

If one-way audio: see Section 10, "RTP Audio Failure"

---

**STEP 7 — Hang up**

1. Hang up from either phone
2. Both calls should disconnect

Check backend logs:
```powershell
docker-compose logs backend --tail=20
```
✅ Expected:
```
📴 Call ended { duration: '45s', status: 'completed', cause: '16 (Normal Clearing)' }
💾 Call record saved to MongoDB { id: '...', caller: '1001', callee: '1002' }
```

---

**STEP 8 — Verify recording**

```powershell
docker exec -it asterisk ls -la /data/recordings/
```
✅ Expected: WAV file created with non-zero size:
```
-rw-r--r-- 1 asterisk asterisk 144000 Jun 18 15:30 call_1002_20240618-153000.wav
```

---

**STEP 9 — Verify MongoDB entry**

```powershell
docker exec -it mongo mongosh -u admin -p mongoSecure2024! --authenticationDatabase admin ai_calling --eval "db.calls.findOne({caller:'1001'},{},{sort:{startTime:-1}})"
```
✅ Expected JSON document with:
```json
{
  "caller": "1001",
  "callee": "1002",
  "status": "completed",
  "duration": 45,
  "recordingPath": "/data/recordings/call_1002_20240618-153000.wav"
}
```

---

**STEP 10 — Verify AMI events via API**

```powershell
# Get all calls from API
curl http://localhost:3000/api/calls

# Get statistics
curl http://localhost:3000/api/calls/stats
```
✅ Expected: JSON with at least 1 call, `status: "completed"`

---

## 🔮 Section 12: Layer 2 Preparation

Layer 2 adds **AI capabilities** to the telephony infrastructure built in Layer 1. Here's exactly how each component connects:

### Layer 2 Components

```
┌─────────────────────────────────────────────────────────────────┐
│                    LAYER 2 ADDITIONS                            │
│                                                                 │
│  ┌─────────────────┐   ┌─────────────────┐  ┌───────────────┐  │
│  │  Whisper.cpp    │   │   Piper TTS     │  │   Llama 3     │  │
│  │  (Speech→Text)  │   │  (Text→Speech)  │  │   (LLM Brain) │  │
│  └────────┬────────┘   └────────┬────────┘  └───────┬───────┘  │
│           │ transcript          │ audio wav          │ response  │
│           └─────────────────────┼────────────────────┘         │
│                                 ▼                               │
│                    ┌────────────────────────┐                   │
│                    │  Node.js Backend (L1)  │                   │
│                    │  (NEW in L2):          │                   │
│                    │  services/ai.js        │                   │
│                    │  services/whisper.js   │                   │
│                    │  services/piper.js     │                   │
│                    │  services/llama.js     │                   │
│                    └───────────┬────────────┘                   │
│                                │ ARI WebSocket + HTTP           │
└────────────────────────────────┼───────────────────────────────┘
                                 │
                    ┌────────────▼────────────┐
                    │  Asterisk ARI (L1)      │
                    │  Port 8088 (add L2)     │
                    └─────────────────────────┘
```

### Layer 2 Integration Plan (No Layer 1 Changes)

#### 1. Enable ARI in Asterisk (add to docker-compose volumes)

```ini
; asterisk/ari.conf  (NEW file in Layer 2)
[general]
enabled = yes
pretty  = yes

[ai-agent]
type   = user
read_only = no
password  = ariSecret2024!
```

#### 2. Add AI services to Node backend

```javascript
// backend/services/whisper.js (NEW in Layer 2)
// Sends audio to Whisper.cpp via HTTP or stdin pipe
// Returns: { transcript: "Hello, I need help..." }

// backend/services/llama.js (NEW in Layer 2)
// Sends transcript to Llama 3 via llama.cpp server API
// Returns: { response: "Sure, I can help with that..." }

// backend/services/piper.js (NEW in Layer 2)
// Sends text to Piper TTS, gets WAV audio back
// Returns: Buffer (WAV audio data)

// backend/services/ari.js (NEW in Layer 2)
// WebSocket connection to Asterisk ARI
// Controls: answer calls, play audio, inject audio, hangup
```

#### 3. AI Call Flow (Layer 2)

```
Inbound call arrives at Asterisk
    │
    ▼
extensions.conf → Stasis(ai-agent)   ← NEW: route to ARI
    │
    ▼
ARI WebSocket event → Node.js
    │
    ├─ Answer call (ARI: POST /ari/channels/{id}/answer)
    │
    ├─ Open external media (ARI: POST /ari/channels/{id}/externalMedia)
    │     ↓ RTP audio stream → Node.js UDP socket
    │
    ├─ Audio → Whisper.cpp → transcript
    │
    ├─ transcript → Llama 3 → AI response text
    │
    ├─ AI text → Piper TTS → WAV audio
    │
    └─ WAV audio → inject back into ARI channel
         ↓ Caller hears AI voice
```

#### 4. MongoDB Schema (already Layer 2 ready)

The `Call` model in `models/Call.js` already includes:
```javascript
aiTranscript: String,   // Whisper output
aiSummary:   String,   // Llama 3 summary
aiSentiment: String,   // positive/neutral/negative
aiMetadata:  Mixed,    // Full AI processing metadata
```

#### 5. No Layer 1 Changes Required

| Layer 1 Component | Layer 2 Action |
|-------------------|----------------|
| `docker-compose.yml` | Add `whisper`, `piper`, `llama` services |
| `pjsip.conf` | No changes |
| `extensions.conf` | Add `Stasis(ai-agent)` context |
| `manager.conf` | No changes |
| `backend/server.js` | Add ARI WebSocket + AI service init |
| `models/Call.js` | Already has AI fields |
| MongoDB | No schema migration needed |

---

## 🛑 Stopping / Cleanup

```powershell
# Stop containers (keep data)
docker-compose down

# Stop and remove volumes (DELETES all data)
docker-compose down -v

# Remove all images
docker-compose down --rmi all

# Full cleanup
docker system prune -af --volumes
```

---

## 📝 License

MIT — Use freely for learning and development.

---

*Built with ❤️ for the AI Voice Calling Agent project. Layer 1 complete. Ready for Layer 2 AI integration.*
#   h a c k v e r s e - p j s i p  
 #   h a c k v e r s e - p j s i p  
 