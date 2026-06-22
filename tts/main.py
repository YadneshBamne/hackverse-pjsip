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
