import { useSyncExternalStore } from 'react';
import { createEngine, type Engine } from '../engine';
import { expoSqliteDriver } from './expo-sqlite-driver';

let engine: Engine | null = null;

/** The app-wide engine instance. */
export function getEngine(): Engine {
  if (!engine) engine = createEngine({ driver: expoSqliteDriver });
  return engine;
}

/**
 * A tiny change signal so screens re-read engine state after something changes
 * (a Dictionary is imported, a Note is sent, History is cleared...).
 */
let version = 0;
const listeners = new Set<() => void>();

export function notifyEngineChanged(): void {
  version++;
  for (const l of listeners) l();
}

export function useEngineVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}
