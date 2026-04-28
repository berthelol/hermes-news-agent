# Hermes News Agent

Your personal AI news scout. Scans Twitter/X for the latest AI developments, scores them with [Hermes](https://hermes-agent.nousresearch.com/), and pings you on Telegram.

**Zero wasted tokens** — Twitter scanning and filtering happens without any LLM calls. Hermes only wakes up when there's something worth reporting.

## How it works

```
Cron (hourly)
  └── TypeScript scanner ($0)
      ├── Twitter API v2 → search by topic keywords
      ├── Filter: min likes, min RTs, language
      ├── Dedup: skip already-seen tweets
      ├── Nothing new? → EXIT (no LLM cost)
      └── New tweets found? → Spawn Hermes
          └── Hermes via OpenRouter (tokens used here)
              ├── Score tweets 0-10 (banger score)
              ├── Write friendly digest
              └── Send to Telegram
```

## Quickstart

### 1. Clone

```bash
git clone https://github.com/YOUR_USER/hermes-news-agent.git
cd hermes-news-agent
```

### 2. Setup

```bash
pnpm run setup
```

The setup wizard walks you through everything:
1. Paste your **Twitter API** bearer token ([developer.x.com](https://developer.x.com))
2. Paste your **OpenRouter** API key ([openrouter.ai/keys](https://openrouter.ai/keys))
3. Paste your **Telegram bot** token (create one via [@BotFather](https://t.me/BotFather))
4. Send `/start` to your bot — the script auto-detects your chat ID

### 3. Run with Docker

```bash
docker compose up -d cron
```

That's it. Your agent scans Twitter every hour and pings you on Telegram.

### 4. Test a single scan

```bash
docker compose run --rm hermes-news
```

## Configuration

Edit `config.yaml` to customize topics, keywords, filters, and schedule.

### Topics

Each topic runs as a separate Twitter search:

```yaml
topics:
  ai-agents:
    enabled: true
    keywords:
      - "AI agent"
      - "agentic AI"
    min_likes: 50
    min_retweets: 5
    languages: ["en", "fr"]
```

### Filters

```yaml
filters:
  exclude_replies: true
  lookback_hours: 24
  max_tweets_per_topic: 15
  min_banger_score: 7       # Only include 7+ in digest
  max_digest_items: 5
```

### Schedule

```yaml
schedule:
  cron: "0 * * * *"         # Every hour
  timezone: "Europe/Paris"
```

Or override via env: `SCAN_CRON="*/30 * * * *"` for every 30 minutes.

## Customization

### Change the agent personality

Edit `SOUL.md` — this is the system prompt that defines how your agent scores and writes digests.

### Add a new topic

Add a new entry under `topics:` in `config.yaml`:

```yaml
topics:
  ai-healthcare:
    enabled: true
    keywords:
      - "AI healthcare"
      - "medical AI"
      - "clinical AI"
    min_likes: 30
    min_retweets: 3
    languages: ["en"]
```

### Run without Docker

```bash
pnpm install
pnpm run build
node dist/index.js
```

Add to crontab: `crontab -e`

```
0 * * * * cd /path/to/hermes-news-agent && node dist/index.js >> data/cron.log 2>&1
```

## Architecture

```
agents/hermes-news/
├── config.yaml          # Topics, keywords, filters, schedule
├── SOUL.md              # Agent personality & scoring rules
├── .env                 # API keys (not committed)
├── src/
│   ├── index.ts         # Orchestrator: scan → filter → score → send
│   ├── config.ts        # Zod-validated config loader
│   ├── twitter.ts       # Twitter API v2 client (zero tokens)
│   ├── dedup.ts         # Seen-tweets tracker (zero tokens)
│   ├── hermes.ts        # Hermes spawner (tokens used here)
│   └── telegram.ts      # Telegram bot delivery
├── data/
│   └── seen-tweets.json # Persisted dedup state (gitignored)
├── Dockerfile
├── docker-compose.yml
└── scripts/
    └── install.sh       # One-command VPS setup
```

## Cost estimate

| Component | Cost |
|-----------|------|
| Twitter API (pay-per-use) | ~$0.005/tweet read. 4 topics x 15 tweets x 24 scans/day = ~$7/mo |
| OpenRouter (Hermes) | ~$0.01-0.05 per digest. ~$1-2/mo if hourly with content |
| Telegram | Free |
| **Total** | **~$8-10/mo** |

Most hourly scans find nothing new = $0 LLM cost.

## VPS deployment

### One-command install

```bash
curl -fsSL https://raw.githubusercontent.com/YOUR_USER/hermes-news-agent/main/scripts/install.sh | bash
```

### CI/CD

Push to `main` → GitHub Actions SSH into your VPS → pull + rebuild + restart.

Set these GitHub secrets:
- `VPS_HOST` — your server IP
- `VPS_USER` — SSH username
- `VPS_SSH_KEY` — private SSH key

## License

MIT
