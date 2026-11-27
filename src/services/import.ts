import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import type { DictionaryInfo, ImportProgress } from '../engine';
import { getEngine, notifyEngineChanged } from './engine';

/**
 * Lets the user pick a Yomitan dictionary zip from Files and imports it.
 * Resolves to null if the user cancelled the picker.
 */
export async function pickAndImportDictionary(
  onProgress?: (p: ImportProgress) => void,
): Promise<DictionaryInfo | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/zip', 'application/x-zip-compressed', 'public.zip-archive'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled) return null;
  const file = new File(picked.assets[0].uri);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = await getEngine().importDictionary(bytes, { onProgress });
    notifyEngineChanged();
    return info;
  } finally {
    try {
      file.delete();
    } catch {
      // The picker's cache copy is best-effort cleanup.
    }
  }
}
