/**
 * The debug overlay is available in every dev session and can be opted into
 * production builds with `?debug=1`. In production without the query flag the
 * game loop skips stats collection entirely.
 */
export function isDebugOverlayEnabled(): boolean {
  if (import.meta.env.DEV) {
    return true;
  }

  if (typeof window === 'undefined') {
    return false;
  }

  return new URLSearchParams(window.location.search).get('debug') === '1';
}
