# ============================================================
# BACKEND DOCKERFILE
# ============================================================
# Multi-stage build is not used here (simple app) but follows
# best practices: non-root user, minimal layers, health check.
# ============================================================

# ── Base Image ────────────────────────────────────────────
# node:20-alpine is the smallest production-ready Node image.
# "alpine" = Alpine Linux (5MB base vs 900MB Ubuntu).
# Node 20 = LTS version with long-term support.
FROM node:20-alpine

# ── Metadata ──────────────────────────────────────────────
LABEL maintainer="AI Calling Agent"
LABEL description="Node.js backend: AMI listener + REST API + MongoDB logger"
LABEL version="1.0.0"

# ── Set working directory ─────────────────────────────────
# All subsequent commands run from /app inside the container.
WORKDIR /app

# ── Install system dependencies ───────────────────────────
# We need 'wget' for the health check and 'dumb-init' for
# proper signal handling (prevents zombie Node processes).
RUN apk add --no-cache \
    wget \
    dumb-init

# ── Copy dependency manifest FIRST ────────────────────────
# Docker caches layers. By copying package.json before source code,
# "npm install" only re-runs when dependencies CHANGE, not every
# code change. This dramatically speeds up rebuilds.
COPY package.json package-lock.json* ./

# ── Install Node dependencies ─────────────────────────────
# --omit=dev skips devDependencies in production
# --no-fund silences funding messages
# --no-audit skips the npm audit (faster; run separately)
RUN npm install --omit=dev --no-fund --no-audit

# ── Copy application source code ──────────────────────────
# Copy AFTER npm install so code changes don't invalidate the cache.
COPY . .

# ── Create recordings directory ───────────────────────────
# This is where the Docker volume will be mounted.
RUN mkdir -p /data/recordings

# ── Security: Run as non-root user ────────────────────────
# Node.js doesn't need root access. Running as root is a
# security risk — if exploited, attacker gets full container access.
# "node" is a built-in user in the node:alpine image (UID 1000).
RUN chown -R node:node /app /data
USER node

# ── Expose port ───────────────────────────────────────────
# Document which port the app listens on.
# Actual port binding happens in docker-compose.yml.
EXPOSE 3000

# ── Health check ──────────────────────────────────────────
# Docker periodically runs this to determine if the container
# is "healthy". If it fails 3 times, container is marked unhealthy.
# wget -q --tries=1 --spider = silent HEAD request (no download)
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD wget -q --tries=1 --spider http://localhost:3000/health || exit 1

# ── Entry point ───────────────────────────────────────────
# dumb-init wraps Node to properly handle OS signals (SIGTERM, SIGINT).
# Without it, Ctrl+C or docker stop might leave zombie processes.
ENTRYPOINT ["dumb-init", "--"]

# ── Start command ─────────────────────────────────────────
CMD ["node", "server.js"]
