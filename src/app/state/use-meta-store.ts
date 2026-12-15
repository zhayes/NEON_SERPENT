import { useSyncExternalStore } from 'react';
import { getMetaStore, type MetaSnapshot } from '@/state/meta-store';

/**
 * React bridge for the framework-free meta store. The server snapshot is only
 * used during non-browser rendering; it keeps the hook safe in tests.
 */
export function useMetaStore(): MetaSnapshot {
  const store = getMetaStore();

  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}