FROM node:22-slim

# Install system deps for Hermes
RUN apt-get update && apt-get install -y \
    git curl python3 ripgrep ffmpeg cron \
    && rm -rf /var/lib/apt/lists/*

# Install Hermes agent
RUN curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh | bash

# Set up app
WORKDIR /app

COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && corepack prepare pnpm@latest --activate && pnpm install --frozen-lockfile 2>/dev/null || pnpm install

COPY . .
RUN pnpm run build

# Create data directory for persistence
RUN mkdir -p /app/data

# Default: run a single scan (cron handles scheduling outside)
CMD ["node", "dist/index.js"]
