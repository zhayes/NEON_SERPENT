/**
 * DEV/E2E-only bridge. The overlay already proves the engine is observable;
 * this hook lets Playwright force a level completion without reaching into
 * React internals. Production builds tree-shake the install branch, and the
 * query-flag path stays read-only for manual debugging.
 */
import type { DamageCause, GameSnapshot } from '@/game/core/types';
import type { PowerUpId } from '@/game/levels/schema';

export interface NeonDebugBridge {
  readonly debug: {
    snapshot(): GameSnapshot;
    completeLevel(): void;
    damage(cause?: DamageCause): void;
    grantPowerUp(id: PowerUpId): void;
    spawnPowerUp(id?: PowerUpId): boolean;
  };
}

declare global {
  interface Window {
    __NEON__?: NeonDebugBridge;
  }
}

export function installDebugBridge(bridge: NeonDebugBridge): () => void {
  if (!import.meta.env.DEV && !isDebugOverlayEnabled()) {
    return () => {};
  }

  window.__NEON__ = bridge;

  return () => {
    if (window.__NEON__ === bridge) {
      delete window.__NEON__;
    }
  };
}

export function isDebugOverlayEnabled(): boolean {
  if (import.meta.env.DEV) {
    return true;
  }

  if (typeof window === 'undefined') {
    return false;
  }

  return new URLSearchParams(window.location.search).get('debug') === '1';
}
