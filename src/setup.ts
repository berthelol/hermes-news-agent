/**
 * Interactive setup script.
 * Walks the user through getting their Telegram chat ID
 * and writes the .env file.
 *
 * Usage: pnpm run setup
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

const ENV_PATH = resolve(process.cwd(), '.env');

function prompt(rl: ReturnType<typeof createInterface>, question: string): Promise<string> {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function pollForChatId(botToken: string): Promise<{ chatId: string; username: string }> {
  // Clear old updates first
  await fetch(`https://api.telegram.org/bot${botToken}/getUpdates?offset=-1`);

  console.log('\n📱 Now open Telegram and send /start to your bot.');
  console.log('   Waiting...\n');

  for (let i = 0; i < 120; i++) {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates?timeout=5`);
    const json = (await res.json()) as {
      ok: boolean;
      result: Array<{
        message?: {
          from: { id: number; first_name: string; username?: string };
          chat: { id: number };
        };
      }>;
    };

    if (json.ok && json.result.length > 0) {
      const msg = json.result[json.result.length - 1].message;
      if (msg) {
        return {
          chatId: String(msg.chat.id),
          username: msg.from.username ?? msg.from.first_name,
        };
      }
    }
  }

  throw new Error('Timed out waiting for message. Please try again.');
}

async function main() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  console.log('');
  console.log('🤖 Hermes News Agent — Setup');
  console.log('============================\n');

  // ── Load existing .env or start fresh ────────────────────────

  let existing: Record<string, string> = {};
  if (existsSync(ENV_PATH)) {
    const raw = readFileSync(ENV_PATH, 'utf-8');
    for (const line of raw.split('\n')) {
      const match = line.match(/^([A-Z_]+)=(.*)$/);
      if (match) existing[match[1]] = match[2];
    }
  }

  // ── Twitter ──────────────────────────────────────────────────

  console.log('Step 1/3 — Twitter API\n');
  console.log('  Get your bearer token at: https://developer.x.com\n');
  const twitterToken =
    (await prompt(rl, `  TWITTER_BEARER_TOKEN [${existing.TWITTER_BEARER_TOKEN ? '***set***' : 'not set'}]: `)) ||
    existing.TWITTER_BEARER_TOKEN ||
    '';

  // ── OpenRouter ───────────────────────────────────────────────

  console.log('\nStep 2/3 — OpenRouter (for Hermes LLM)\n');
  console.log('  Get your API key at: https://openrouter.ai/keys\n');
  const openrouterKey =
    (await prompt(rl, `  OPENROUTER_API_KEY [${existing.OPENROUTER_API_KEY ? '***set***' : 'not set'}]: `)) ||
    existing.OPENROUTER_API_KEY ||
    '';

  // ── Telegram ─────────────────────────────────────────────────

  console.log('\nStep 3/3 — Telegram Bot\n');
  console.log('  1. Open Telegram and search for @BotFather');
  console.log('  2. Send /newbot and follow the prompts');
  console.log('  3. Copy the bot token\n');
  const botToken =
    (await prompt(rl, `  TELEGRAM_BOT_TOKEN [${existing.TELEGRAM_BOT_TOKEN ? '***set***' : 'not set'}]: `)) ||
    existing.TELEGRAM_BOT_TOKEN ||
    '';

  let chatId = existing.TELEGRAM_CHAT_ID || '';

  if (botToken && !chatId) {
    // Verify the token works
    const me = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const meJson = (await me.json()) as { ok: boolean; result?: { username: string } };

    if (!meJson.ok || !meJson.result) {
      console.log('\n  ❌ Invalid bot token. Check and try again.');
      rl.close();
      process.exit(1);
    }

    console.log(`\n  ✅ Bot found: @${meJson.result.username}`);

    const { chatId: detected, username } = await pollForChatId(botToken);
    chatId = detected;
    console.log(`  ✅ Got it! Chat ID: ${chatId} (${username})\n`);

    // Send confirmation
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: '✅ Setup complete! Your agent will ping you here.',
      }),
    });
  } else if (chatId) {
    console.log(`\n  Chat ID already set: ${chatId}`);
  }

  // ── Write .env ───────────────────────────────────────────────

  const env = [
    `TWITTER_BEARER_TOKEN=${twitterToken}`,
    `TELEGRAM_BOT_TOKEN=${botToken}`,
    `TELEGRAM_CHAT_ID=${chatId}`,
    `OPENROUTER_API_KEY=${openrouterKey}`,
    `HERMES_BIN=hermes`,
  ].join('\n');

  writeFileSync(ENV_PATH, env + '\n');
  console.log(`✅ Saved to ${ENV_PATH}`);

  // Also write OpenRouter key to hermes/.env so Hermes CLI can use it
  const hermesEnvPath = resolve(process.cwd(), 'hermes', '.env');
  writeFileSync(hermesEnvPath, `OPENROUTER_API_KEY=${openrouterKey}\n`);
  console.log(`✅ Saved Hermes config to ${hermesEnvPath}\n`);

  // ── Next steps ───────────────────────────────────────────────

  console.log('Next steps:');
  console.log('  Test a scan:  pnpm run scan');
  console.log('  Deploy:       docker compose up -d cron');
  console.log('');

  rl.close();
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
