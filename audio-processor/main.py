"""
audio-processor / main.py
=========================
Production FastAPI service that:
  1. Manages a pool of UDP ports (9998-10002) for RTP audio ingestion.
  2. Spawns a background thread per session that receives raw RTP from Asterisk
     ExternalMedia, strips the 12-byte header, runs WebRTC VAD to detect
     end-of-utterance, transcribes with Faster-Whisper, and POSTs the
     transcript to the conversation-engine.

Key design decisions
--------------------
- Threading (not asyncio) for UDP listeners — recvfrom() is blocking I/O and
  plays better with the GIL-releasing socket calls than asyncio UDP.
- The WhisperModel is loaded once at startup and shared across all threads;
  faster-whisper's CTranslate2 backend is thread-safe for inference.
- A threading.Lock guards the port pool and session registry.
- Each thread checks a threading.Event to know when to shut down cleanly.
"""

from __future__ import annotations

import logging
import os
import re
import socket
import struct
import threading
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional

import httpx
import numpy as np
import webrtcvad
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
log = logging.getLogger("audio-processor")

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
CONVERSATION_ENGINE_URL = "http://conversation-engine:4000"
TRANSCRIPT_ENDPOINT = f"{CONVERSATION_ENGINE_URL}/conversation/transcript"

# Pool of internal Docker UDP ports for RTP ingestion.
# These are reachable inside the Docker network; they are NOT exposed to host.
UDP_PORT_POOL: list[int] = [9998, 9999, 10000, 10001, 10002]

# RTP header is always 12 bytes (fixed part, no CSRC extensions assumed).
RTP_HEADER_BYTES = 12

# Audio parameters from Asterisk slin16 ExternalMedia
SAMPLE_RATE_IN = 8_000        # Hz — slin (signed linear 16-bit, 8 kHz)
SAMPLE_RATE_WHISPER = 16_000  # Hz — Whisper requires 16 kHz

# WebRTC VAD
VAD_MODE = 3                  # 0-3; 3 = most aggressive (fewest false positives)
VAD_FRAME_MS = 30             # milliseconds per VAD frame
VAD_FRAME_SAMPLES = (SAMPLE_RATE_IN * VAD_FRAME_MS) // 1000  # 240 samples
VAD_FRAME_BYTES = VAD_FRAME_SAMPLES * 2                       # 480 bytes (int16)

# Silence threshold: 1000 ms → how many consecutive silent frames mark EOU
SILENCE_THRESHOLD_MS = int(os.environ.get("SILENCE_THRESHOLD_MS", "1000"))
SILENCE_FRAMES_NEEDED = SILENCE_THRESHOLD_MS // VAD_FRAME_MS  # e.g. 33 frames for 1000ms

# Safety ceiling: discard any utterance longer than 30 seconds to avoid OOM
MAX_UTTERANCE_SECONDS = 30
MAX_UTTERANCE_BYTES = SAMPLE_RATE_IN * MAX_UTTERANCE_SECONDS * 2  # int16

# UDP socket receive buffer
UDP_RECV_BUFFER = 4096

# Minimum meaningful transcript (skip pure punctuation / whitespace)
_PUNCTUATION_ONLY = re.compile(r"^[\s\W]+$")


# ---------------------------------------------------------------------------
# Whisper model — loaded once at startup
# ---------------------------------------------------------------------------
_whisper_model = None
_whisper_device: str = "unknown"
_whisper_compute_type: str = "unknown"


def _load_whisper() -> None:
    """Load Faster-Whisper once at startup; prefer CUDA, fall back to CPU."""
    global _whisper_model, _whisper_device, _whisper_compute_type

    from faster_whisper import WhisperModel  # imported here so startup errors are clear

    model_name = os.environ.get("WHISPER_MODEL", "base")

    try:
        log.info("Loading Whisper model %r on CUDA (int8_float16) …", model_name)
        _whisper_model = WhisperModel(
            model_name,
            device="cuda",
            compute_type="int8_float16",
        )
        _whisper_device = "cuda"
        _whisper_compute_type = "int8_float16"
        log.info("Whisper model loaded on CUDA successfully.")
    except Exception as cuda_err:
        log.warning("CUDA unavailable (%s). Falling back to CPU.", cuda_err)
        log.info("Loading Whisper model %r on CPU (int8) …", model_name)
        _whisper_model = WhisperModel(
            model_name,
            device="cpu",
            compute_type="int8",
        )
        _whisper_device = "cpu"
        _whisper_compute_type = "int8"
        log.info("Whisper model loaded on CPU (int8) successfully.")


# ---------------------------------------------------------------------------
# Session registry
# ---------------------------------------------------------------------------
class SessionState(str, Enum):
    STARTING = "starting"
    LISTENING = "listening"
    STOPPING = "stopping"
    STOPPED = "stopped"
    ERROR = "error"


@dataclass
class AudioSession:
    session_id: str
    caller_id: str
    channel_id: str
    port: int
    state: SessionState = SessionState.STARTING
    stop_event: threading.Event = field(default_factory=threading.Event)
    thread: Optional[threading.Thread] = None
    utterances_processed: int = 0
    started_at: float = field(default_factory=time.time)
    last_error: Optional[str] = None


class SessionRegistry:
    """Thread-safe registry for active audio sessions and the UDP port pool."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._sessions: dict[str, AudioSession] = {}
        self._free_ports: list[int] = list(UDP_PORT_POOL)

    def allocate_port(self) -> Optional[int]:
        with self._lock:
            if not self._free_ports:
                return None
            return self._free_ports.pop(0)

    def release_port(self, port: int) -> None:
        with self._lock:
            if port not in self._free_ports:
                self._free_ports.append(port)
                self._free_ports.sort()

    def register(self, session: AudioSession) -> None:
        with self._lock:
            self._sessions[session.session_id] = session

    def unregister(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)

    def get(self, session_id: str) -> Optional[AudioSession]:
        with self._lock:
            return self._sessions.get(session_id)

    def set_state(self, session_id: str, state: SessionState) -> None:
        with self._lock:
            if session_id in self._sessions:
                self._sessions[session_id].state = state

    def increment_utterances(self, session_id: str) -> None:
        with self._lock:
            if session_id in self._sessions:
                self._sessions[session_id].utterances_processed += 1

    def set_error(self, session_id: str, error: str) -> None:
        with self._lock:
            if session_id in self._sessions:
                self._sessions[session_id].state = SessionState.ERROR
                self._sessions[session_id].last_error = error

    def snapshot(self) -> list[dict]:
        with self._lock:
            return [
                {
                    "sessionId": s.session_id,
                    "callerId": s.caller_id,
                    "channelId": s.channel_id,
                    "port": s.port,
                    "state": s.state,
                    "utterancesProcessed": s.utterances_processed,
                    "startedAt": s.started_at,
                    "lastError": s.last_error,
                }
                for s in self._sessions.values()
            ]

    def available_ports(self) -> list[int]:
        with self._lock:
            return list(self._free_ports)


registry = SessionRegistry()

# ---------------------------------------------------------------------------
# Core UDP listener (runs in its own thread per session)
# ---------------------------------------------------------------------------

def _strip_rtp_header(data: bytes) -> bytes:
    """
    Strip the 12-byte fixed RTP header.

    RTP header layout (RFC 3550):
      0                   1                   2                   3
      0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
     +-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
     |V=2|P|X|  CC   |M|     PT      |       sequence number         |
     |                           timestamp                           |
     |           synchronization source (SSRC) identifier           |
     +-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+

    Asterisk ExternalMedia does not include CSRC or extensions in the
    minimal slin16 stream, so we always skip exactly 12 bytes.
    """
    if len(data) <= RTP_HEADER_BYTES:
        return b""
    return data[RTP_HEADER_BYTES:]


def _pcm_bytes_to_float32_16k(pcm_bytes: bytes) -> np.ndarray:
    """
    Convert raw slin16 (8 kHz, int16 LE) bytes to float32 at 16 kHz.

    Steps:
      1. Interpret bytes as int16 little-endian samples.
      2. Normalise to [-1.0, 1.0] by dividing by 32768.
      3. Upsample 8 kHz → 16 kHz by repeating each sample twice (nearest
         neighbour, sufficient quality for speech at 8 kHz source).
    """
    samples_8k = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    # np.repeat([a, b, c], 2) → [a, a, b, b, c, c]
    samples_16k = np.repeat(samples_8k, 2)
    return samples_16k


def _transcribe(audio_float32_16k: np.ndarray) -> tuple[str, str]:
    """
    Run Faster-Whisper on a float32 16 kHz numpy array.

    Returns (transcript_text, detected_language).
    """
    segments, info = _whisper_model.transcribe(
        audio_float32_16k,
        language=None,          # auto-detect (multilingual)
        beam_size=5,
        vad_filter=False,       # we already handle VAD ourselves
        word_timestamps=False,
    )
    parts: list[str] = []
    for seg in segments:
        text = seg.text.strip()
        if text:
            parts.append(text)
    full_text = " ".join(parts).strip()
    detected_lang = info.language if info else "unknown"
    return full_text, detected_lang


def _post_transcript(
    session_id: str,
    transcript: str,
    language: str,
    asr_latency_ms: int = 0
) -> None:
    """POST the transcript to the conversation engine (fire-and-forget)."""
    payload = {
        "sessionId": session_id,
        "transcript": transcript,
        "language": language,
        "isFinal": True,
        "asrLatencyMs": asr_latency_ms
    }
    try:
        resp = httpx.post(
            TRANSCRIPT_ENDPOINT,
            json=payload,
            timeout=10.0,
        )
        resp.raise_for_status()
        log.info(
            "[%s] Transcript posted (lang=%s, len=%d chars, status=%d)",
            session_id,
            language,
            len(transcript),
            resp.status_code,
        )
    except Exception as exc:
        log.error("[%s] Failed to POST transcript: %s", session_id, exc)


def _process_utterance_async(speech_bytes: bytes, session_id: str) -> None:
    """
    Worker function to process, transcribe, and post the utterance in a separate thread.
    This prevents the main UDP listener thread from blocking on Whisper inference.
    """
    try:
        start_asr = time.time()
        audio_f32 = _pcm_bytes_to_float32_16k(speech_bytes)
        transcript, language = _transcribe(audio_f32)
        asr_latency_ms = int((time.time() - start_asr) * 1000)
        
        # Skip empty / punctuation-only transcripts (noise bursts)
        if transcript and not _PUNCTUATION_ONLY.match(transcript):
            log.info(
                "[%s] Transcript [%s]: %r (ASR: %dms)",
                session_id,
                language,
                transcript[:120],
                asr_latency_ms,
            )
            _post_transcript(session_id, transcript, language, asr_latency_ms)
            registry.increment_utterances(session_id)
        else:
            log.debug("[%s] Discarding empty/noise transcript.", session_id)
    except Exception as exc:
        log.error("[%s] Async transcription error: %s", session_id, exc)


def _trigger_interruption(channel_id: str, session_id: str) -> None:
    """Fire-and-forget HTTP call to backend to cancel active playback (barge-in)."""
    if not channel_id:
        return
        
    def _call():
        try:
            backend_url = os.environ.get("BACKEND_URL", "http://backend:3000")
            log.info("[%s] Inbound speech detected. Sending cancellation to backend for channel %s", session_id, channel_id)
            resp = httpx.post(f"{backend_url}/api/call/cancel", json={"channelId": channel_id}, timeout=2.0)
            log.debug("[%s] Interruption post response: %d", session_id, resp.status_code)
        except Exception as exc:
            log.error("[%s] Failed to send interruption request: %s", session_id, exc)

    # Spawn thread to avoid blocking the main UDP audio loop
    threading.Thread(target=_call, name=f"interrupt-{session_id}", daemon=True).start()


def _udp_listener(session: AudioSession) -> None:
    """
    Background thread: bind a UDP socket and process incoming RTP packets.

    State machine per utterance:
      - Accumulate PCM bytes into `speech_buffer`.
      - After each VAD_FRAME_BYTES chunk, ask WebRTC VAD whether it's speech.
      - Track consecutive silent frames; on SILENCE_FRAMES_NEEDED consecutive
        silent frames following at least one speech frame → end-of-utterance.
      - Transcribe, post, reset, repeat.
    """
    session_id = session.session_id
    port = session.port
    log.info("[%s] UDP listener starting on port %d", session_id, port)

    # --- Set up WebRTC VAD ---
    vad = webrtcvad.Vad(VAD_MODE)

    # --- Bind UDP socket ---
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("0.0.0.0", port))
        sock.settimeout(0.5)   # allows checking stop_event every 500 ms
    except OSError as exc:
        log.error("[%s] Cannot bind UDP port %d: %s", session_id, port, exc)
        registry.set_error(session_id, str(exc))
        return

    registry.set_state(session_id, SessionState.LISTENING)
    log.info("[%s] Listening for RTP on UDP:%d", session_id, port)

    # Per-utterance state
    speech_buffer = bytearray()    # raw int16 PCM bytes of current utterance
    vad_leftover = bytearray()     # partial VAD frame accumulator
    speech_detected = False        # have we seen speech in this utterance?
    silent_frame_count = 0         # consecutive silent VAD frames
    speech_frame_count = 0         # consecutive speech VAD frames
    interruption_sent = False      # did we send a cancel request for this turn?

    try:
        while not session.stop_event.is_set():
            # --- Receive RTP packet ---
            try:
                data, _ = sock.recvfrom(UDP_RECV_BUFFER)
            except socket.timeout:
                # No data within 500 ms — loop back and check stop_event
                continue
            except OSError as exc:
                if not session.stop_event.is_set():
                    log.error("[%s] Socket error: %s", session_id, exc)
                break

            # --- Strip 12-byte RTP header ---
            pcm_chunk_raw = _strip_rtp_header(data)
            if not pcm_chunk_raw:
                continue

            # Asterisk ExternalMedia sends PCM in big-endian (network byte order).
            # Convert big-endian to little-endian for WebRTC VAD and Whisper.
            try:
                if len(pcm_chunk_raw) % 2 != 0:
                    pcm_chunk_raw = pcm_chunk_raw[:-1]
                pcm_chunk = np.frombuffer(pcm_chunk_raw, dtype='>i2').astype('<i2').tobytes()
            except Exception as e:
                log.error("[%s] Failed to byte-swap PCM: %s", session_id, e)
                continue

            # Safety: discard if utterance buffer is already at the ceiling
            if len(speech_buffer) >= MAX_UTTERANCE_BYTES:
                log.warning(
                    "[%s] Utterance exceeded %ds ceiling; force-flushing.",
                    session_id,
                    MAX_UTTERANCE_SECONDS,
                )
                # Treat as end-of-utterance
                speech_detected = True
                silent_frame_count = SILENCE_FRAMES_NEEDED  # trigger below

            # --- Accumulate into speech buffer ---
            speech_buffer.extend(pcm_chunk)
            vad_leftover.extend(pcm_chunk)

            # --- Process complete VAD frames from leftover ---
            while len(vad_leftover) >= VAD_FRAME_BYTES:
                frame = bytes(vad_leftover[:VAD_FRAME_BYTES])
                vad_leftover = vad_leftover[VAD_FRAME_BYTES:]

                try:
                    is_speech = vad.is_speech(frame, SAMPLE_RATE_IN)
                except Exception:
                    # Malformed frame — treat as silence
                    is_speech = False

                if is_speech:
                    speech_detected = True
                    silent_frame_count = 0
                    speech_frame_count += 1
                    if speech_frame_count >= 3 and not interruption_sent:
                        interruption_sent = True
                        _trigger_interruption(session.channel_id, session_id)
                elif speech_detected:
                    speech_frame_count = 0
                    silent_frame_count += 1

            # --- End-of-utterance check ---
            if speech_detected and silent_frame_count >= SILENCE_FRAMES_NEEDED:
                log.info(
                    "[%s] End-of-utterance detected (%d bytes PCM @ 8 kHz). Spawning transcription thread.",
                    session_id,
                    len(speech_buffer),
                )

                # Spawn a separate thread to process transcription
                t_transcribe = threading.Thread(
                    target=_process_utterance_async,
                    args=(bytes(speech_buffer), session_id),
                    name=f"transcribe-{session_id}-{session.utterances_processed}",
                    daemon=True
                )
                t_transcribe.start()

                # Reset utterance state immediately to keep receiving audio
                speech_buffer.clear()
                vad_leftover.clear()
                speech_detected = False
                silent_frame_count = 0
                speech_frame_count = 0
                interruption_sent = False

    finally:
        sock.close()
        registry.set_state(session_id, SessionState.STOPPED)
        log.info("[%s] UDP listener stopped (port %d freed).", session_id, port)


# ---------------------------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Audio Processor",
    description=(
        "Receives RTP audio from Asterisk ExternalMedia, detects end-of-utterance "
        "via WebRTC VAD, transcribes with Faster-Whisper, and forwards transcripts "
        "to the conversation engine."
    ),
    version="1.0.0",
)


@app.on_event("startup")
def on_startup() -> None:
    """Load the Whisper model before the server starts accepting requests."""
    log.info("Audio Processor starting up …")
    _load_whisper()
    log.info(
        "Startup complete. Whisper ready on %s (%s). Available ports: %s",
        _whisper_device,
        _whisper_compute_type,
        registry.available_ports(),
    )


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------

class StartSessionRequest(BaseModel):
    sessionId: str
    callerId: str
    channelId: str


class StopSessionRequest(BaseModel):
    sessionId: str


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/health")
def health() -> JSONResponse:
    """Health check: returns service status and Whisper model info."""
    return JSONResponse({
        "status": "healthy",
        "whisper": {
            "model": os.environ.get("WHISPER_MODEL", "base"),
            "device": _whisper_device,
            "computeType": _whisper_compute_type,
            "loaded": _whisper_model is not None,
        },
        "ports": {
            "pool": UDP_PORT_POOL,
            "available": registry.available_ports(),
            "inUse": [p for p in UDP_PORT_POOL if p not in registry.available_ports()],
        },
        "activeSessions": registry.snapshot(),
    })


@app.post("/session/start")
def start_session(req: StartSessionRequest) -> JSONResponse:
    """
    Allocate a UDP port, spin up a listener thread, and return the port.

    Body: { sessionId, callerId, channelId }
    Returns: { port, sessionId }
    """
    # Prevent duplicate sessions
    if registry.get(req.sessionId):
        raise HTTPException(
            status_code=409,
            detail=f"Session '{req.sessionId}' already exists.",
        )

    # Allocate a free port
    port = registry.allocate_port()
    if port is None:
        raise HTTPException(
            status_code=503,
            detail="No UDP ports available. All sessions are in use.",
        )

    # Build session object
    session = AudioSession(
        session_id=req.sessionId,
        caller_id=req.callerId,
        channel_id=req.channelId,
        port=port,
    )
    registry.register(session)

    # Start background listener thread
    t = threading.Thread(
        target=_udp_listener,
        args=(session,),
        name=f"udp-listener-{req.sessionId}",
        daemon=True,   # exits when main process exits
    )
    t.start()
    session.thread = t

    log.info(
        "[%s] Session started — caller=%s channel=%s port=%d",
        req.sessionId,
        req.callerId,
        req.channelId,
        port,
    )

    return JSONResponse(
        status_code=201,
        content={"sessionId": req.sessionId, "port": port},
    )


@app.post("/session/stop")
def stop_session(req: StopSessionRequest) -> JSONResponse:
    """
    Signal the listener thread to stop and release the UDP port.

    Body: { sessionId }
    Returns: { sessionId, status }
    """
    session = registry.get(req.sessionId)
    if not session:
        raise HTTPException(
            status_code=404,
            detail=f"Session '{req.sessionId}' not found.",
        )

    registry.set_state(req.sessionId, SessionState.STOPPING)
    session.stop_event.set()   # signals the UDP listener loop to exit

    # Wait briefly for the thread to finish (non-blocking from caller's view)
    if session.thread and session.thread.is_alive():
        session.thread.join(timeout=2.0)

    registry.release_port(session.port)
    registry.unregister(req.sessionId)

    log.info("[%s] Session stopped. Port %d returned to pool.", req.sessionId, session.port)

    return JSONResponse({"sessionId": req.sessionId, "status": "stopped"})


@app.get("/session/{session_id}/status")
def session_status(session_id: str) -> JSONResponse:
    """Return the current state of a session."""
    session = registry.get(session_id)
    if not session:
        raise HTTPException(
            status_code=404,
            detail=f"Session '{session_id}' not found.",
        )
    return JSONResponse({
        "sessionId": session.session_id,
        "callerId": session.caller_id,
        "channelId": session.channel_id,
        "port": session.port,
        "state": session.state,
        "utterancesProcessed": session.utterances_processed,
        "startedAt": session.started_at,
        "lastError": session.last_error,
    })


# ---------------------------------------------------------------------------
# Entrypoint (for direct execution / debugging outside Docker)
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=5555, reload=False)
