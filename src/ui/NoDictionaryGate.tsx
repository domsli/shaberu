import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {
  cancelBundledDownload,
  installBundledDictionary,
  isBusy,
  useBundledStatus,
  type BundledStatus,
} from '../services/bundled';
import { pickAndImportDictionary } from '../services/import';
import { colors, common } from './theme';

const SKIPPED_KEY = 'bundledDictionary.skipped';

function describe(status: BundledStatus): string {
  switch (status.phase) {
    case 'checking':
      return 'Checking for the dictionary…';
    case 'downloading': {
      const mb = Math.round(status.totalBytes / 1024 / 1024);
      return `Downloading the Bundled Dictionary (${mb} MB)… ${Math.round(status.fraction * 100)}%`;
    }
    case 'decompressing':
      return `Unpacking… ${Math.round(status.fraction * 100)}%`;
    case 'verifying':
      return 'Verifying…';
    case 'installing':
      return 'Installing…';
    default:
      return '';
  }
}

function progressOf(status: BundledStatus): number | null {
  if (status.phase === 'downloading') return status.fraction * 0.8;
  if (status.phase === 'decompressing') return 0.8 + status.fraction * 0.15;
  if (status.phase === 'verifying' || status.phase === 'installing') return 0.97;
  return null;
}

/**
 * Shown instead of Search while no Dictionary is installed. On first launch it
 * starts downloading the Bundled Dictionary; the user can skip that and import
 * their own Dictionary instead.
 */
export function NoDictionaryGate() {
  const status = useBundledStatus();
  const [skipped, setSkipped] = useState(() => Storage.getItemSync(SKIPPED_KEY) === 'true');
  const [importing, setImporting] = useState<number | null>(null);

  useEffect(() => {
    if (!skipped && status.phase === 'idle') void installBundledDictionary();
    // Only on first mount: later downloads are started by the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function importOwn() {
    cancelBundledDownload();
    Storage.setItemSync(SKIPPED_KEY, 'true');
    setSkipped(true);
    try {
      setImporting(0);
      await pickAndImportDictionary((p) => setImporting(p.fraction));
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(null);
    }
  }

  function download() {
    Storage.setItemSync(SKIPPED_KEY, 'false');
    setSkipped(false);
    void installBundledDictionary();
  }

  const busy = isBusy(status);
  const progress = progressOf(status);

  return (
    <View style={[common.screen, styles.container]}>
      <Text style={styles.title}>A Dictionary is needed to search</Text>
      <Text style={common.body}>
        Shaberu works offline, so it needs at least one Dictionary installed. It can download the Bundled Dictionary
        (Jitendex, based on JMdict, with Tatoeba example sentences), or you can import your own Yomitan dictionary.
      </Text>

      {busy && (
        <View style={styles.progressBox}>
          <Text style={common.body}>{describe(status)}</Text>
          {progress !== null ? (
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          ) : (
            <ActivityIndicator />
          )}
          <Text style={common.muted}>You can keep the app open while this finishes.</Text>
        </View>
      )}

      {status.phase === 'error' && (
        <View style={styles.progressBox}>
          <Text style={[common.body, { color: colors.danger }]}>{status.message}</Text>
          <Pressable style={common.button} onPress={download}>
            <Text style={common.buttonText}>Retry download</Text>
          </Pressable>
        </View>
      )}

      {!busy && status.phase !== 'error' && (
        <Pressable style={common.button} onPress={download}>
          <Text style={common.buttonText}>Download the Bundled Dictionary</Text>
        </Pressable>
      )}

      <Pressable style={common.secondaryButton} onPress={importOwn} disabled={importing !== null}>
        <Text style={common.secondaryButtonText}>
          {importing === null
            ? busy
              ? 'Skip and import my own Dictionary'
              : 'Import my own Yomitan Dictionary'
            : `Importing… ${Math.round(importing * 100)}%`}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 16, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '600', color: colors.text },
  progressBox: { gap: 8 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' },
  bar: { height: 6, backgroundColor: colors.accent },
});
