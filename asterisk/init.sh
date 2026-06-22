#!/bin/sh
# ============================================================
# init.sh — Custom startup script for Asterisk Container
# ============================================================
# Executed by mlan/asterisk entrypoint during startup.
# Resolves the REST API directory location mismatch.
# ============================================================

echo "🤖 Run custom initialization script: linking rest-api..."

# Ensure target directory exists and link the rest-api files
mkdir -p /var/lib/asterisk
ln -sf /usr/share/asterisk/rest-api /var/lib/asterisk/rest-api

echo "✅ Linked rest-api directory successfully"
