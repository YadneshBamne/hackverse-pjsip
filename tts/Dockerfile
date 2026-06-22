FROM python:3.11-slim

# ── System deps ────────────────────────────────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
        wget \
        curl \
        espeak-ng \
        libespeak-ng1 \
        libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

# ── Python deps ────────────────────────────────────────────────────────────────
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ── Voice model directories ────────────────────────────────────────────────────
RUN mkdir -p /voices /data/responses

# ── Download English voice (en_US-lessac-medium) ──────────────────────────────
RUN wget -q -O /voices/en_US-lessac-medium.onnx \
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx" \
    && wget -q -O /voices/en_US-lessac-medium.onnx.json \
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json"

# ── Download Hindi voice (hi_IN-priyamvada-medium) ────────────────────────────
RUN wget -q -O /voices/hi_IN-priyamvada-medium.onnx \
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx" \
    && wget -q -O /voices/hi_IN-priyamvada-medium.onnx.json \
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx.json"


# ── Download Marathi voice (best-effort, falls back to Hindi at runtime) ───────
# Try multiple known community paths; failure is acceptable.
RUN set -e; \
    MR_ONNX="/voices/mr_IN-shreya-medium.onnx"; \
    MR_JSON="/voices/mr_IN-shreya-medium.onnx.json"; \
    wget -q -O "$MR_ONNX" \
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/mr/mr_IN/shreya/medium/mr_IN-shreya-medium.onnx" \
    && wget -q -O "$MR_JSON" \
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/mr/mr_IN/shreya/medium/mr_IN-shreya-medium.onnx.json" \
    || { \
        echo "WARNING: Marathi voice model not found at primary path, trying fallback…"; \
        wget -q -O "$MR_ONNX" \
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/mr/mr_IN/vits-low/mr_IN-vits-low.onnx" \
        && wget -q -O "$MR_JSON" \
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/mr/mr_IN/vits-low/mr_IN-vits-low.onnx.json" \
        || echo "WARNING: Marathi voice download failed entirely — will fall back to Hindi at runtime."; \
       }

# ── Application source ─────────────────────────────────────────────────────────
COPY main.py .

# ── Runtime ────────────────────────────────────────────────────────────────────
EXPOSE 5500

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "5500", "--workers", "1", "--log-level", "info"]
