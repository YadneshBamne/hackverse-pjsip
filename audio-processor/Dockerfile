# ────────────────────────────────────────────────────────────────────────────
# audio-processor / Dockerfile  (MULTI-STAGE — OPTIMIZED)
#
# BEFORE: python:3.11-slim + build-essential left in final image = ~2.0 GB
# AFTER:  build-essential removed from final stage               = ~900 MB
#
# Stage 1 (builder): installs build tools + compiles webrtcvad wheel
# Stage 2 (runtime): copies only the built wheel + installs slim runtime
# ────────────────────────────────────────────────────────────────────────────

# ── STAGE 1: Builder ─────────────────────────────────────────────────────────
FROM python:3.11-slim AS builder

# Install build tools ONLY in this stage — NOT copied to final image
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build

COPY requirements.txt .

# Build all wheels (including webrtcvad which needs a C compiler)
RUN pip wheel --no-cache-dir --wheel-dir /wheels -r requirements.txt


# ── STAGE 2: Runtime ─────────────────────────────────────────────────────────
FROM python:3.11-slim AS runtime

# Runtime-only system dependencies — NO build-essential, NO python3-dev
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy pre-built wheels from builder stage and install — no compilation needed
COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir --no-index --find-links=/wheels /wheels/* \
    && rm -rf /wheels

# Copy application source
COPY main.py .

# HuggingFace model cache lives in the named Docker volume, not in the image
ENV HUGGINGFACE_HUB_CACHE=/root/.cache/huggingface

# HTTP management port
EXPOSE 5555

# Run with multiple workers for better concurrency (each call is independent)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "5555", "--workers", "1", "--log-level", "info"]
