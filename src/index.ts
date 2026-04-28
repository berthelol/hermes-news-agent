import { loadEnv, loadConfig } from './config.js';
import { searchTweets, type RawTweet } from './twitter.js';
import { Dedup } from './dedup.js';
import { scoreWithHermes } from './hermes.js';
import { sendTelegram, sendError } from './telegram.js';

async function run(): Promise<void> {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`[scan] Starting at ${new Date().toISOString()}`);

  const env = loadEnv();
  const config = loadConfig();

  const dedup = new Dedup(config.data.dir);
  dedup.cleanup(config.data.seen_tweets_ttl_days);

  // ── Step 1: Scan all enabled topics (ZERO tokens) ────────────

  const allTweets: Array<RawTweet & { topic: string }> = [];

  const enabledTopics = Object.entries(config.topics).filter(
    ([, topic]) => topic.enabled
  );

  for (const [topicName, topic] of enabledTopics) {
    try {
      const tweets = await searchTweets(env.TWITTER_BEARER_TOKEN, topic, topicName, {
        excludeReplies: config.filters.exclude_replies,
        lookbackHours: config.filters.lookback_hours,
        maxResults: config.filters.max_tweets_per_topic,
      });

      // Deduplicate
      const newTweets = tweets.filter((t) => !dedup.isSeen(t.id));
      console.log(`[${topicName}] ${newTweets.length} new (${tweets.length - newTweets.length} already seen)`);

      for (const t of newTweets) {
        allTweets.push({ ...t, topic: topicName });
      }
    } catch (err) {
      console.error(`[${topicName}] Error: ${err instanceof Error ? err.message : err}`);
    }
  }

  console.log(`[scan] Total new tweets across all topics: ${allTweets.length}`);

  // ── Step 2: If nothing new, exit early ($0 tokens) ───────────

  if (allTweets.length === 0) {
    console.log('[scan] No new tweets found. Skipping Hermes. $0 spent.');
    if (config.telegram.send_empty_digest) {
      await sendTelegram(
        {
          digest: [],
          summary: 'Quiet hour — nothing notable.',
          skipped_count: 0,
          total_processed: 0,
        },
        env
      );
    }
    return;
  }

  // ── Step 3: Score with Hermes (tokens used here) ─────────────

  // Mark all as seen BEFORE scoring (so we don't re-process on failure)
  dedup.markSeen(allTweets.map((t) => t.id));

  const digest = await scoreWithHermes(allTweets, config, env);

  // ── Step 4: Send to Telegram ─────────────────────────────────

  if (digest.digest.length > 0 || config.telegram.send_empty_digest) {
    await sendTelegram(digest, env);
  } else {
    console.log('[scan] No bangers found. Skipping Telegram.');
  }
}

// ── Main ────────────────────────────────────────────────────────

run().catch(async (err) => {
  console.error('[fatal]', err);
  try {
    const env = loadEnv();
    await sendError(err instanceof Error ? err.message : String(err), env);
  } catch {
    // Can't even send error to Telegram, just log
  }
  process.exit(1);
});
