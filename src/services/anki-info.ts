import { AppState, Linking } from 'react-native';
import { clearPasteboard, readAnkiJson } from '../../modules/anki-pasteboard';
import { parseAnkiInfo, type AnkiInfo } from '../engine';

export const ANKI_INFO_CALLBACK = 'shaberu://anki-info';
const INFO_FOR_ADDING_URL = `anki://x-callback-url/infoForAdding?x-success=${encodeURIComponent(ANKI_INFO_CALLBACK)}`;

/** Whether a link is AnkiMobile returning from infoForAdding. */
export function isAnkiInfoCallback(path: string): boolean {
  return /^(?:shaberu:\/\/|\/)anki-info(?:[?#]|$)/.test(path);
}

/**
 * Asks AnkiMobile for its profiles, decks and note types. AnkiMobile puts them
 * on the pasteboard and switches back to Shaberu; when the app is active
 * again, the data is read, the pasteboard cleared, and the parsed result (or
 * null if it was missing or unreadable) returned.
 */
export async function fetchAnkiInfo(): Promise<AnkiInfo | null> {
  let resolveReturned = () => {};
  const returned = new Promise<void>((resolve) => (resolveReturned = resolve));
  let left = false;
  const sub = AppState.addEventListener('change', (state) => {
    if (state !== 'active') left = true;
    else if (left) resolveReturned();
  });
  try {
    await Linking.openURL(INFO_FOR_ADDING_URL);
    await returned;
  } finally {
    sub.remove();
  }
  const json = await readAnkiJson();
  if (json !== null) await clearPasteboard();
  return parseAnkiInfo(json);
}
