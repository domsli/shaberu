import { requireOptionalNativeModule } from 'expo-modules-core';

interface AnkiPasteboardModule {
  readAnkiJsonAsync(): Promise<string | null>;
  clearAsync(): Promise<void>;
}

/** Null when the native module is not in this build (e.g. Expo Go or Android). */
const native = requireOptionalNativeModule<AnkiPasteboardModule>('AnkiPasteboard');

/** The infoForAdding JSON AnkiMobile left on the pasteboard, or null. */
export async function readAnkiJson(): Promise<string | null> {
  return native ? native.readAnkiJsonAsync() : null;
}

/** Clears the pasteboard after reading AnkiMobile's data. */
export async function clearPasteboard(): Promise<void> {
  await native?.clearAsync();
}

export const isAvailable = native !== null;
