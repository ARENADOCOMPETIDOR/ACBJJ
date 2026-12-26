export const ARENA_SUBSCRIBER_STALE_AFTER_MS = 90_000;

export function isArenaSubscriberStale(lastSeenAt: unknown, now = Date.now()): boolean {
  const timestamp = Number(lastSeenAt);
  return !Number.isFinite(timestamp) || timestamp <= 0 || now - timestamp >= ARENA_SUBSCRIBER_STALE_AFTER_MS;
}
