/**
 * Shared in-memory cache + inflight deduplication for Hub tiles on the server.
 * Prevents duplicate Supabase queries when /api/hub/tiles/[tile] and /api/hub/brief
 * request the same tile (e.g. mustwatch, activity) concurrently or within TTL.
 */

const memo = new Map<string, { at: number; body: any }>();
const inflight = new Map<string, Promise<any>>();

export const HUB_TILE_TTL: Record<string, number> = {
  totw: 10 * 60e3,
  spotted: 10 * 60e3,
  standings: 5 * 60e3,
  ticker: 15 * 60e3,
  mustwatch: 30e3,
  activity: 30e3,
  contracts: 60e3,
  reports: 60e3,
  moves: 60e3,
};

export async function cachedHubTile<T>(
  key: string,
  ttlMs: number,
  bypass: boolean,
  loader: () => Promise<T>,
): Promise<T> {
  if (!bypass) {
    const hit = memo.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.body as T;
  }
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const job = loader().then((body) => {
    if (memo.size > 500) memo.clear();
    memo.set(key, { at: Date.now(), body });
    return body;
  });
  inflight.set(key, job);
  try {
    return await job;
  } finally {
    inflight.delete(key);
  }
}
