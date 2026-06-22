# ────────────────────────────────────────────────────────────
# Conversation Engine — Dockerfile
# Base: node:20-alpine  |  Port: 4000
# ────────────────────────────────────────────────────────────
FROM node:20-alpine

# Set working directory
WORKDIR /app

# Install production dependencies only
COPY package.json ./
RUN npm install --production

# Copy all source files
COPY . .

# Expose conversation engine port
EXPOSE 4000

# Health-check so Docker knows when the service is ready
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:4000/health || exit 1

# Start the service
CMD ["node", "server.js"]
