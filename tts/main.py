"""
TTS Service — Piper TTS / FastAPI
==================================
Provides HTTP endpoints for text-to-speech synthesis, health checks, and
per-session WAV file cleanup.

Port  : 5500
Output: /data/responses/{sessionId}_{turnId}.wav
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
import wave
from pathlib import Path
from typing import Dict, Optional

import aiofiles
import aiofiles.os
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

# ── Logging ───────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger("tts-service")

# ── Constants ─────────────────────────────────────────────────────────────────
VOICES_DIR = Path(os.getenv("VOICES_DIR", "/voices"))
RESPONSES_DIR = Path(os.getenv("RESPONSES_DIR", "/data/responses"))
WAV_MAX_AGE_SECONDS = int(os.getenv("WAV_MAX_AGE_SECONDS", "3600"))  # 1 hour
CLEANUP_INTERVAL_SECONDS = int(os.getenv("CLEANUP_INTERVAL_SECONDS", "300"))  # 5 min

# Voice model filenames (stem → model file stem)
VOICE_MODEL_MAP: Dict[str, str] = {
    "en": "en_US-lessac-medium",
    "hi": "hi_IN-priyamvada-medium",
    "mr": "mr_IN-shreya-medium",   # falls back to Hindi if absent
}

STATIC_PHRASES = {
    "greeting_en": ("Hello! Welcome to the Government Helpline. How can I assist you today?", "en"),
    "greeting_hi": ("नमस्ते! सरकारी हेल्पलाइन में आपका स्वागत है। मैं आपकी कैसे मदद कर सकती हूँ?", "hi"),
    "greeting_mr": ("नमस्कार! शासकीय हेल्पलाइनमध्ये आपले स्वागत आहे. मी आपली कशी मदत करू शकते?", "mr"),
    "farewell_en": ("Thank you for calling. Have a great day!", "en"),
    "farewell_hi": ("कॉल करने के लिए धन्यवाद। आपका दिन शुभ हो!", "hi"),
    "farewell_mr": ("कॉल केल्याबद्दल धन्यवाद. तुमचा दिवस चांगला जाऊ दे!", "mr"),
    "ask_complaint_en": ("Hello! How can I help you today? Please tell me about your concern.", "en"),
    "ask_complaint_hi": ("नमस्ते! मैं आपकी कैसे मदद कर सकती हूँ? कृपया अपनी समस्या बताएं।", "hi"),
    "ask_complaint_mr": ("नमस्कार! मी आपली कशी मदत करू शकते? कृपया तुमची समस्या सांगा.", "mr"),
    "fallback_en": ("I understand your concern. Could you please provide more details so I can help you better?", "en"),
    "fallback_hi": ("मैं आपकी समस्या समझ रही हूँ। क्या आप कृपया थोड़ा और विवरण दे सकती हैं ताकि मैं बेहतर मदद कर सकूँ?", "hi"),
    "fallback_mr": ("मला तुमची समस्या समजत आहे. तुम्ही कृपया अधिक तपशील देऊ शकता का जेणेकरून मी अधिक चांगल्या प्रकारे मदत करू शकेन?", "mr"),
}


def _pre_synthesize_static_phrases() -> None:
    """Pre-synthesize and cache all static greeting, farewell, and fallback messages."""
    cache_dir = RESPONSES_DIR / "cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    
    for key, (text, lang) in STATIC_PHRASES.items():
        wav_path = cache_dir / f"{key}.wav"
        if wav_path.exists():
            logger.info("Static phrase '%s' already cached.", key)
            continue
            
        voice = _loaded_voices.get(lang)
        if not voice:
            logger.warning("Voice for '%s' not loaded, skipping static caching.", lang)
            continue
            
        try:
            logger.info("Pre-synthesizing static phrase '%s' …", key)
            _synthesize_blocking(voice, text, wav_path)
            logger.info("Successfully cached static phrase '%s'.", key)
        except Exception as exc:
            logger.error("Failed to pre-synthesize static phrase '%s': %s", key, exc)



# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class SynthesizeRequest(BaseModel):
    """Request body for the /synthesize endpoint."""

    text: str = Field(..., min_length=1, description="Text to synthesize.")
    language: str = Field(..., pattern=r"^(en|hi|mr)$", description="Language code: en / hi / mr.")
    sessionId: str = Field(..., min_length=1, description="Unique session identifier.")
    turnId: int = Field(..., ge=0, description="Turn number within the session.")


class SynthesizeResponse(BaseModel):
    """Response body for the /synthesize endpoint."""

    wavPath: str
    durationMs: int
    language: str


class HealthResponse(BaseModel):
    """Response body for the /health endpoint."""

    status: str
    voices: Dict[str, str]


# ── Voice registry ────────────────────────────────────────────────────────────

# Mapping: language code → loaded PiperVoice instance (populated at startup)
_loaded_voices: Dict[str, object] = {}

# Mapping: language code → model stem used (for health reporting)
_voice_labels: Dict[str, str] = {}


def _load_voices() -> None:
    """
    Load all available Piper voice models at startup.

    Marathi model is optional — if absent the runtime falls back to Hindi.
    """
    try:
        from piper.voice import PiperVoice  # type: ignore
    except ImportError as exc:
        logger.critical("Cannot import piper.voice: %s", exc)
        raise RuntimeError("piper-tts package is not installed correctly.") from exc

    for lang, model_stem in VOICE_MODEL_MAP.items():
        onnx_path = VOICES_DIR / f"{model_stem}.onnx"
        json_path = VOICES_DIR / f"{model_stem}.onnx.json"

        if not onnx_path.exists() or not json_path.exists():
            if lang == "mr":
                logger.warning(
                    "Marathi model '%s' not found — will fall back to Hindi (hi).",
                    model_stem,
                )
                continue  # handled below after the loop
            else:
                logger.error(
                    "Required voice model '%s' missing from %s. "
                    "Synthesis for language '%s' will fail.",
                    model_stem,
                    VOICES_DIR,
                    lang,
                )
                continue

        try:
            voice = PiperVoice.load(str(onnx_path), config_path=str(json_path), use_cuda=False)
            _loaded_voices[lang] = voice
            _voice_labels[lang] = model_stem
            logger.info("Loaded voice '%s' for language '%s'.", model_stem, lang)
        except Exception as exc:  # noqa: BLE001
            logger.error("Failed to load voice '%s': %s", model_stem, exc)

    # Marathi fallback: if mr was not loaded, alias it to hi
    if "mr" not in _loaded_voices:
        if "hi" in _loaded_voices:
            _loaded_voices["mr"] = _loaded_voices["hi"]
            _voice_labels["mr"] = _voice_labels["hi"] + " (hi fallback)"
            logger.info("Marathi aliased to Hindi fallback voice.")
        else:
            logger.error("Neither Marathi nor Hindi voice is available — mr synthesis disabled.")


def _get_voice(language: str):
    """Return the loaded PiperVoice for *language*, raising 500 if unavailable."""
    voice = _loaded_voices.get(language)
    if voice is None:
        raise HTTPException(
            status_code=500,
            detail=f"Voice model for language '{language}' is not available.",
        )
    return voice


# ── WAV helpers ───────────────────────────────────────────────────────────────

def _wav_duration_ms(wav_path: Path) -> int:
    """Return duration of a WAV file in milliseconds."""
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        return int(frames / rate * 1000)


# ── Background cleanup task ───────────────────────────────────────────────────

async def _cleanup_old_wavs() -> None:
    """
    Background coroutine: every CLEANUP_INTERVAL_SECONDS, delete WAV files
    in RESPONSES_DIR that are older than WAV_MAX_AGE_SECONDS.
    """
    logger.info(
        "WAV cleanup task started (max age=%ds, interval=%ds).",
        WAV_MAX_AGE_SECONDS,
        CLEANUP_INTERVAL_SECONDS,
    )
    while True:
        await asyncio.sleep(CLEANUP_INTERVAL_SECONDS)
        now = time.time()
        try:
            for entry in RESPONSES_DIR.iterdir():
                if entry.suffix != ".wav":
                    continue
                try:
                    age = now - entry.stat().st_mtime
                    if age > WAV_MAX_AGE_SECONDS:
                        await aiofiles.os.remove(entry)
                        logger.debug("Deleted stale WAV: %s (age=%.0fs)", entry.name, age)
                except Exception as exc:  # noqa: BLE001
                    logger.warning("Could not delete %s: %s", entry, exc)
        except Exception as exc:  # noqa: BLE001
            logger.error("Cleanup iteration error: %s", exc)


# ── FastAPI app ───────────────────────────────────────────────────────────────

app = FastAPI(
    title="TTS Service",
    description="Multilingual Text-to-Speech synthesis using Piper TTS.",
    version="1.0.0",
)


@app.on_event("startup")
async def startup_event() -> None:
    """Initialize voice models and background tasks on startup."""
    RESPONSES_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("Responses directory: %s", RESPONSES_DIR)

    _load_voices()
    
    # Pre-synthesize static phrases to minimize call setup latency
    _pre_synthesize_static_phrases()

    # Launch background cleanup task
    asyncio.create_task(_cleanup_old_wavs())
    logger.info("TTS service ready on port 5500.")


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.post("/synthesize", response_model=SynthesizeResponse, status_code=200)
async def synthesize(req: SynthesizeRequest) -> SynthesizeResponse:
    """
    Synthesize *text* in the requested *language* and write a WAV file to disk.

    Returns the path to the WAV file, its duration in milliseconds, and the
    effective language used (which may differ from the request when Marathi
    falls back to Hindi).
    """
    voice = _get_voice(req.language)
    effective_lang = req.language

    filename = f"{req.sessionId}_{req.turnId}.wav"
    wav_path = RESPONSES_DIR / filename

    logger.info(
        "Synthesize request — lang=%s session=%s turn=%d text_len=%d",
        req.language,
        req.sessionId,
        req.turnId,
        len(req.text),
    )

    # Normalize text to check against cached static phrases
    norm_req = req.text.strip().lower().replace("?", "").replace(".", "").replace("!", "").replace("।", "").replace(",", "")
    matched_key = None
    for key, (val_text, val_lang) in STATIC_PHRASES.items():
        if val_lang == req.language:
            norm_val = val_text.strip().lower().replace("?", "").replace(".", "").replace("!", "").replace("।", "").replace(",", "")
            if norm_req == norm_val:
                matched_key = key
                break

    if matched_key:
        cache_path = RESPONSES_DIR / "cache" / f"{matched_key}.wav"
        if cache_path.exists():
            logger.info("Serving pre-synthesized cache for static phrase '%s' (0ms synthesis latency)", matched_key)
            try:
                import shutil
                shutil.copy(str(cache_path), str(wav_path))
                duration_ms = _wav_duration_ms(wav_path)
                if req.language == "mr" and "hi fallback" in _voice_labels.get("mr", ""):
                    effective_lang = "hi"
                return SynthesizeResponse(
                    wavPath=str(wav_path),
                    durationMs=duration_ms,
                    language=effective_lang,
                )
            except Exception as copy_exc:
                logger.error("Failed to copy cached file, falling back to synthesis: %s", copy_exc)

    try:
        # Run the blocking Piper synthesis in a thread-pool executor so we
        # don't block the asyncio event loop.
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, _synthesize_blocking, voice, req.text, wav_path)
    except Exception as exc:
        logger.exception("Synthesis failed for session=%s turn=%d: %s", req.sessionId, req.turnId, exc)
        raise HTTPException(status_code=500, detail=f"Synthesis error: {exc}") from exc

    if not wav_path.exists():
        logger.error("Synthesis produced no output file at %s", wav_path)
        raise HTTPException(status_code=500, detail="Synthesis produced no output file.")

    try:
        duration_ms = _wav_duration_ms(wav_path)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not read WAV duration for %s: %s", wav_path, exc)
        duration_ms = 0

    # If the loaded mr voice is actually the Hindi fallback, report the
    # effective language as "hi" so callers can detect the fallback.
    if req.language == "mr" and "hi fallback" in _voice_labels.get("mr", ""):
        effective_lang = "hi"

    logger.info(
        "Synthesized %s — duration=%dms path=%s",
        filename,
        duration_ms,
        wav_path,
    )

    return SynthesizeResponse(
        wavPath=str(wav_path),
        durationMs=duration_ms,
        language=effective_lang,
    )


def _resample_to_8khz(wav_path: Path) -> None:
    """Resample a WAV file to 8000 Hz mono 16-bit PCM for Asterisk compatibility."""
    import audioop
    import wave

    temp_path = wav_path.with_suffix(".tmp.wav")
    try:
        with wave.open(str(wav_path), "rb") as r_file:
            n_channels = r_file.getnchannels()
            sampwidth = r_file.getsampwidth()
            framerate = r_file.getframerate()
            n_frames = r_file.getnframes()
            
            if framerate == 8000:
                return  # Already 8 kHz

            frames = r_file.readframes(n_frames)

        # Perform rate conversion
        resampled_frames, _ = audioop.ratecv(
            frames, sampwidth, n_channels, framerate, 8000, None
        )

        with wave.open(str(temp_path), "wb") as w_file:
            w_file.setnchannels(n_channels)
            w_file.setsampwidth(sampwidth)
            w_file.setframerate(8000)
            w_file.writeframes(resampled_frames)

        temp_path.replace(wav_path)
        logger.info("Resampled WAV to 8kHz: %s (from %dHz)", wav_path.name, framerate)
    except Exception as exc:
        logger.error("Failed to resample WAV %s: %s", wav_path, exc)
        if temp_path.exists():
            try:
                temp_path.unlink()
            except:
                pass


def _synthesize_blocking(voice, text: str, wav_path: Path) -> None:
    """
    Blocking synthesis call — runs inside a thread-pool executor.

    Uses wave.open to write the PCM frames produced by Piper directly to a
    WAV container, which gives us a well-formed file with correct headers.
    """
    with wave.open(str(wav_path), "wb") as wav_file:
        voice.synthesize(text, wav_file)

    _resample_to_8khz(wav_path)



@app.get("/health", response_model=HealthResponse, status_code=200)
async def health() -> HealthResponse:
    """
    Health check endpoint.

    Returns the service status and a map of loaded voice labels so that
    the orchestrator can verify which models are available.
    """
    return HealthResponse(
        status="ok",
        voices=dict(_voice_labels),
    )


@app.delete("/session/{session_id}", status_code=200)
async def delete_session(session_id: str) -> JSONResponse:
    """
    Delete all WAV files belonging to *session_id*.

    Files are matched by the prefix ``{session_id}_`` so that only files
    for the given session are removed.
    """
    if not session_id or "/" in session_id or ".." in session_id:
        raise HTTPException(status_code=400, detail="Invalid sessionId.")

    deleted: list[str] = []
    errors: list[str] = []

    prefix = f"{session_id}_"
    try:
        entries = list(RESPONSES_DIR.iterdir())
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Could not list responses directory: {exc}") from exc

    for entry in entries:
        if entry.suffix == ".wav" and entry.name.startswith(prefix):
            try:
                await aiofiles.os.remove(entry)
                deleted.append(entry.name)
                logger.info("Deleted session WAV: %s", entry.name)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Could not delete %s: %s", entry.name, exc)
                errors.append(entry.name)

    return JSONResponse(
        content={
            "sessionId": session_id,
            "deleted": deleted,
            "errors": errors,
        }
    )
