/**
 * Quick health check — sends a test message to Telegram.
 * Usage: pnpm run ping
 */

import { loadEnv } from './config.js';

const env = loadEnv();

const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    chat_id: env.TELEGRAM_CHAT_ID,
    text: '🏓 Pong! Your agent is configured correctly.',
  }),
});

if (res.ok) {
  console.log('✅ Message sent — check Telegram.');
} else {
  const body = await res.text();
  console.error(`❌ Failed: ${body}`);
  process.exit(1);
}
