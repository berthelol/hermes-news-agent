#!/bin/bash
# ──────────────────────────────────────────────────────────────
# Hermes News Agent — VPS Bootstrap Script
# Run this once on a fresh VPS to set everything up.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/YOUR_USER/hermes-news-agent/main/scripts/install.sh | bash
#
# Prerequisites: git, docker, docker-compose
# ──────────────────────────────────────────────────────────────

set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/YOUR_USER/hermes-news-agent.git}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/hermes-news-agent}"

echo "🤖 Hermes News Agent — VPS Setup"
echo "================================="

# ── Check prerequisites ─────────────────────────────────────────

for cmd in git docker; do
  if ! command -v "$cmd" &> /dev/null; then
    echo "❌ $cmd is required but not installed."
    echo "   Install Docker: https://docs.docker.com/engine/install/"
    exit 1
  fi
done

# Check docker compose (v2)
if ! docker compose version &> /dev/null; then
  echo "❌ docker compose v2 is required."
  echo "   Install: https://docs.docker.com/compose/install/"
  exit 1
fi

# ── Clone repo ──────────────────────────────────────────────────

if [ -d "$INSTALL_DIR" ]; then
  echo "📁 Directory exists, pulling latest..."
  cd "$INSTALL_DIR"
  git pull origin main
else
  echo "📁 Cloning repo..."
  git clone "$REPO_URL" "$INSTALL_DIR"
  cd "$INSTALL_DIR"
fi

# ── Setup .env ──────────────────────────────────────────────────

if [ ! -f .env ]; then
  cp .env.example .env
  echo ""
  echo "📝 Created .env from template. Fill in your API keys:"
  echo "   nano $INSTALL_DIR/.env"
  echo ""
  echo "   Required keys:"
  echo "   - TWITTER_BEARER_TOKEN  (https://developer.x.com)"
  echo "   - TELEGRAM_BOT_TOKEN   (@BotFather on Telegram)"
  echo "   - TELEGRAM_CHAT_ID     (@userinfobot on Telegram)"
  echo "   - OPENROUTER_API_KEY   (https://openrouter.ai/keys)"
  echo ""
  echo "After filling in .env, run:"
  echo "   cd $INSTALL_DIR && docker compose up -d cron"
  echo ""
else
  echo "✅ .env already exists"
fi

# ── Build & start ───────────────────────────────────────────────

echo ""
read -p "Start the agent now? (y/N) " -n 1 -r
echo ""

if [[ $REPLY =~ ^[Yy]$ ]]; then
  echo "🔨 Building Docker image..."
  docker compose build

  echo "🚀 Starting cron scheduler..."
  docker compose up -d cron

  echo ""
  echo "✅ Agent is running! It will scan Twitter every hour."
  echo "   Logs: docker compose logs -f cron"
  echo "   Stop: docker compose down"
  echo "   Test: docker compose run --rm hermes-news"
else
  echo ""
  echo "To start later:"
  echo "   cd $INSTALL_DIR"
  echo "   docker compose build"
  echo "   docker compose up -d cron"
fi
