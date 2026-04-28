import type { Topic } from './config.js';

export interface RawTweet {
  id: string;
  text: string;
  author_id: string;
  author_username: string;
  author_name: string;
  created_at: string;
  likes: number;
  retweets: number;
  replies: number;
  views: number;
  url: string;
}

interface TwitterSearchResponse {
  data?: Array<{
    id: string;
    text: string;
    author_id: string;
    created_at: string;
    public_metrics: {
      retweet_count: number;
      reply_count: number;
      like_count: number;
      impression_count: number;
    };
  }>;
  includes?: {
    users?: Array<{
      id: string;
      username: string;
      name: string;
    }>;
  };
  meta?: {
    result_count: number;
    next_token?: string;
  };
}

function buildSearchQuery(topic: Topic, excludeReplies: boolean): string {
  // Combine keywords with OR, wrap multi-word keywords in quotes
  const keywordQuery = topic.keywords
    .map((kw) => (kw.includes(' ') ? `"${kw}"` : kw))
    .join(' OR ');

  const parts: string[] = [`(${keywordQuery})`];

  // Language filter (supported on pay-per-use)
  if (topic.languages.length > 0) {
    const langFilter = topic.languages.map((l) => `lang:${l}`).join(' OR ');
    parts.push(`(${langFilter})`);
  }

  // Exclude replies — use -is:reply (v2 API) not -filter:replies (premium only)
  if (excludeReplies) {
    parts.push('-is:reply');
  }

  // Exclude retweets to get original content only
  parts.push('-is:retweet');

  // NOTE: min_faves, min_retweets, since, until are NOT available on pay-per-use.
  // We filter engagement in code after fetching, and use start_time/end_time API params.

  return parts.join(' ');
}

export async function searchTweets(
  bearerToken: string,
  topic: Topic,
  topicName: string,
  opts: { excludeReplies: boolean; lookbackHours: number; maxResults: number }
): Promise<RawTweet[]> {
  const query = buildSearchQuery(topic, opts.excludeReplies);

  // Use start_time API param instead of since: query operator
  const startTime = new Date(Date.now() - opts.lookbackHours * 60 * 60 * 1000).toISOString();

  // Fetch more than needed so we have enough after engagement filtering
  const fetchCount = Math.min(opts.maxResults * 3, 100);

  const params = new URLSearchParams({
    query,
    max_results: String(Math.max(fetchCount, 10)),
    start_time: startTime,
    'tweet.fields': 'created_at,public_metrics,author_id',
    'user.fields': 'username,name',
    expansions: 'author_id',
    sort_order: 'relevancy',
  });

  const url = `https://api.x.com/2/tweets/search/recent?${params}`;

  console.log(`[${topicName}] Searching: ${query}`);

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Twitter API ${res.status}: ${body}`);
  }

  const json = (await res.json()) as TwitterSearchResponse;

  if (!json.data || json.data.length === 0) {
    console.log(`[${topicName}] No tweets found`);
    return [];
  }

  // Build user lookup
  const users = new Map<string, { username: string; name: string }>();
  for (const user of json.includes?.users ?? []) {
    users.set(user.id, { username: user.username, name: user.name });
  }

  const allTweets: RawTweet[] = json.data.map((t) => {
    const user = users.get(t.author_id) ?? { username: 'unknown', name: 'Unknown' };
    return {
      id: t.id,
      text: t.text,
      author_id: t.author_id,
      author_username: user.username,
      author_name: user.name,
      created_at: t.created_at,
      likes: t.public_metrics.like_count,
      retweets: t.public_metrics.retweet_count,
      replies: t.public_metrics.reply_count,
      views: t.public_metrics.impression_count,
      url: `https://x.com/${user.username}/status/${t.id}`,
    };
  });

  // Filter by engagement thresholds in code (not available as query operators on pay-per-use)
  const filtered = allTweets
    .filter((t) => t.likes >= topic.min_likes && t.retweets >= topic.min_retweets)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, opts.maxResults);

  console.log(`[${topicName}] Found ${allTweets.length} tweets, ${filtered.length} pass engagement filter (>=${topic.min_likes} likes, >=${topic.min_retweets} RTs)`);
  return filtered;
}
