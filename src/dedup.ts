import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

interface SeenEntry {
  id: string;
  seen_at: string;
}

export class Dedup {
  private seen: Map<string, string>;
  private filePath: string;

  constructor(dataDir: string) {
    this.filePath = resolve(dataDir, 'seen-tweets.json');
    this.seen = new Map();
    this.load();
  }

  private load(): void {
    try {
      const raw = readFileSync(this.filePath, 'utf-8');
      const entries: SeenEntry[] = JSON.parse(raw);
      for (const entry of entries) {
        this.seen.set(entry.id, entry.seen_at);
      }
      console.log(`[dedup] Loaded ${this.seen.size} seen tweets`);
    } catch {
      console.log('[dedup] No seen-tweets.json found, starting fresh');
    }
  }

  isSeen(tweetId: string): boolean {
    return this.seen.has(tweetId);
  }

  markSeen(tweetIds: string[]): void {
    const now = new Date().toISOString();
    for (const id of tweetIds) {
      this.seen.set(id, now);
    }
    this.save();
  }

  /** Remove entries older than ttlDays */
  cleanup(ttlDays: number): void {
    const cutoff = Date.now() - ttlDays * 24 * 60 * 60 * 1000;
    let removed = 0;
    for (const [id, seenAt] of this.seen) {
      if (new Date(seenAt).getTime() < cutoff) {
        this.seen.delete(id);
        removed++;
      }
    }
    if (removed > 0) {
      console.log(`[dedup] Cleaned up ${removed} old entries`);
      this.save();
    }
  }

  private save(): void {
    const entries: SeenEntry[] = Array.from(this.seen.entries()).map(
      ([id, seen_at]) => ({ id, seen_at })
    );
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(entries, null, 2));
  }
}
