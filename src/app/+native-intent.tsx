import { parseAnkiCallback } from '../engine';
import { getEngine, notifyEngineChanged } from '../services/engine';

/**
 * Handles incoming links before routing. AnkiMobile's x-success callback
 * (shaberu://anki-added?expression=…&reading=…) records a Sent Note, which
 * makes the pair Mined, and leaves the user on the screen they added from.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    const added = parseAnkiCallback(path);
    if (added) {
      getEngine().recordSentNote(added.expression, added.reading);
      notifyEngineChanged();
      return initial ? '/' : null;
    }
  } catch {
    // Never crash on a malformed link.
  }
  return path;
}
