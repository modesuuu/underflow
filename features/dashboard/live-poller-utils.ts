/**
 * Gap (ms) inside which a fresh fetchAll run makes the WS `authed`
 * refetch redundant (login-burst Fix 2B): at login the mount fetch
 * runs, then the socket authenticates a moment later — without this
 * the same posts/notifications/conversations were downloaded twice.
 */
export const AUTHED_REFETCH_DEDUP_MS = 2000;

/**
 * True when the `authed` refetch may be skipped because fetchAll
 * already ran recently (e.g. the mount fetch just before the socket
 * authenticated). A last run of 0 (never ran) never skips.
 */
export function shouldSkipAuthedRefetch(
  lastFetchAllAtMs: number,
  nowMs: number,
): boolean {
  return nowMs - lastFetchAllAtMs < AUTHED_REFETCH_DEDUP_MS;
}
