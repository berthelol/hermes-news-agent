import type { Digest, DigestItem } from './hermes.js';
import type { Env } from './config.js';

function formatDigestItem(item: DigestItem, index: number): string {
  const scoreEmoji =
    item.score >= 9 ? '🔥' : item.score >= 7 ? '⚡' : '📌';

  return [
    `${scoreEmoji} *${item.title}* (${item.score}/10)`,
    item.take,
    `→ [@${item.author}](${item.url})`,
  ].join('\n');
}

function formatDigest(digest: Digest): string {
  if (digest.digest.length === 0) {
    return `📡 *Agent Digest*\n\n${digest.summary}\n\n_No bangers today. Checked ${digest.total_processed} tweets._`;
  }

  const items = digest.digest
    .sort((a, b) => b.score - a.score)
    .map((item, i) => formatDigestItem(item, i))
    .join('\n\n');

  const footer = `\n\n---\n_${digest.summary} | ${digest.total_processed} scanned, ${digest.skipped_count} skipped_`;

  return `📡 *Agent Digest*\n\n${items}${footer}`;
}

export async function sendTelegram(
  digest: Digest,
  env: Env
): Promise<void> {
  const message = formatDigest(digest);

  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text: message,
      parse_mode: 'Markdown',
      disable_web_page_preview: false,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Telegram API ${res.status}: ${body}`);
  }

  console.log('[telegram] Digest sent');
}

export async function sendError(
  error: string,
  env: Env
): Promise<void> {
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text: `⚠️ *Agent Digest Error*\n\n\`${error}\``,
      parse_mode: 'Markdown',
    }),
  }).catch(() => {});
}
