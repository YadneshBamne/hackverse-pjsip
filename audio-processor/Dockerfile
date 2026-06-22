FROM python:3.11-slim

# Install system dependencies:
#   libgomp1 — required by ctranslate2 (OpenMP runtime)
#   ffmpeg    — required by faster-whisper for audio decoding
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    ffmpeg \
    build-essential \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies first (layer cache-friendly)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY main.py .

# Whisper model cache directory
RUN mkdir -p /models

# Environment: point HuggingFace Hub cache to /models so the Whisper
# model is persisted in the Docker volume between restarts.
ENV HUGGINGFACE_HUB_CACHE=/models

# HTTP management port (UDP ports 9998-10002 are internal Docker-network
# ports and do NOT need EXPOSE — Asterisk reaches them inside the stack).
EXPOSE 5555

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "5555"]
