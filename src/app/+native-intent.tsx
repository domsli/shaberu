import { parseAnkiCallback } from '../engine';
import { isAnkiInfoCallback } from '../services/anki-info';
import { getEngine, notifyEngineChanged } from '../services/engine';

/**
 * Handles incoming links before routing.
 * - AnkiMobile's addnote x-success callback (shaberu://anki-added?expression=…&reading=…)
 *   records a Sent Note, which makes the pair Mined.
 * - Its infoForAdding callback (shaberu://anki-info) carries nothing: the Anki
 *   settings screen reads the pasteboard when the app becomes active.
 * Both leave the user on the screen they came from.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    const added = parseAnkiCallback(path);
    if (added) {
      getEngine().recordSentNote(added.expression, added.reading);
      notifyEngineChanged();
      return initial ? '/' : null;
    }
    if (isAnkiInfoCallback(path)) return initial ? '/' : null;
  } catch {
    // Never crash on a malformed link.
  }
  return path;
}
