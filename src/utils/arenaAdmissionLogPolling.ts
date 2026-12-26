export const ARENA_ADMISSION_LOGS_REFRESH_INTERVAL_MS = 15_000;

/**
 * The room state itself remains polled every four seconds. Only the heavier
 * staff-only admission history uses this slower refresh interval.
 */
export function shouldRefreshArenaAdmissionLogs(lastRefreshAt: number, now = Date.now()): boolean {
  return !Number.isFinite(lastRefreshAt)
    || lastRefreshAt <= 0
    || now - lastRefreshAt >= ARENA_ADMISSION_LOGS_REFRESH_INTERVAL_MS;
}
