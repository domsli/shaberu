import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  checkForBundledUpdate,
  dismissBundledUpdate,
  installBundledUpdate,
  isBusy,
  useAvailableUpdate,
  useBundledStatus,
} from '../services/bundled';
import { colors, common } from './theme';

let checkedThisSession = false;

/**
 * A notice above search results when a newer Bundled Dictionary build is
 * published. It never blocks searching; the user chooses when to download.
 */
export function BundledUpdateNotice() {
  const update = useAvailableUpdate();
  const status = useBundledStatus();

  useEffect(() => {
    if (checkedThisSession) return;
    checkedThisSession = true;
    void checkForBundledUpdate();
  }, []);

  if (!update) return null;
  const busy = isBusy(status);
  const mb = Math.round(update.compressedSize / 1024 / 1024);

  let message = `A newer Bundled Dictionary (${update.version}, ${mb} MB) is available.`;
  if (status.phase === 'downloading') message = `Downloading update… ${Math.round(status.fraction * 100)}%`;
  else if (status.phase === 'decompressing') message = `Unpacking update… ${Math.round(status.fraction * 100)}%`;
  else if (busy) message = 'Installing update…';
  else if (status.phase === 'error') message = `Update failed: ${status.message}`;

  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{message}</Text>
      {!busy && (
        <View style={styles.buttons}>
          <Pressable onPress={() => void installBundledUpdate()} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.action}>{status.phase === 'error' ? 'Retry' : 'Download'}</Text>
          </Pressable>
          <Pressable onPress={dismissBundledUpdate} accessibilityRole="button" hitSlop={6}>
            <Text style={common.muted}>Later</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
    gap: 6,
  },
  text: { fontSize: 14, color: colors.text },
  buttons: { flexDirection: 'row', gap: 20 },
  action: { fontSize: 14, color: colors.accent, fontWeight: '600' },
});
