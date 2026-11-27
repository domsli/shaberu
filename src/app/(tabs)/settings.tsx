import { Link } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DictionaryInfo } from '../../engine';
import { getEngine, notifyEngineChanged, useEngineVersion } from '../../services/engine';
import {
  checkForBundledUpdate,
  installBundledDictionary,
  installBundledUpdate,
  isBusy,
  useAvailableUpdate,
  useBundledStatus,
} from '../../services/bundled';
import { pickAndImportDictionary } from '../../services/import';
import { colors, common } from '../../ui/theme';

export default function SettingsScreen() {
  useEngineVersion();
  const dictionaries = getEngine().listDictionaries();
  const [progress, setProgress] = useState<{ fraction: number; stage: string } | null>(null);

  async function onImport() {
    try {
      setProgress({ fraction: 0, stage: 'Choosing file' });
      await pickAndImportDictionary(setProgress);
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }

  function move(index: number, delta: number) {
    const ids = dictionaries.map((d) => d.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + delta, 0, id);
    getEngine().setDictionaryOrder(ids);
    notifyEngineChanged();
  }

  function confirmDelete(d: DictionaryInfo) {
    Alert.alert(`Delete ${d.title}?`, 'Its Entries will be removed. Your History and Mined Entries are kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          getEngine().deleteDictionary(d.id);
          notifyEngineChanged();
        },
      },
    ]);
  }

  return (
    <ScrollView style={common.screen} contentContainerStyle={common.padded}>
      <Text style={common.heading}>Dictionaries</Text>
      <Text style={common.muted}>Higher Dictionaries' definitions are shown first.</Text>
      {dictionaries.length === 0 && <Text style={common.muted}>No Dictionaries installed.</Text>}
      {dictionaries.map((d, i) => (
        <View key={d.id} style={styles.dictionary}>
          <View style={styles.dictionaryText}>
            <Text style={common.body}>{d.title}</Text>
            <Text style={common.muted}>
              {d.bundledVersion ? `Bundled Dictionary · ${d.revision}` : d.revision}
            </Text>
          </View>
          <IconButton label="↑" accessibilityLabel={`Move ${d.title} up`} disabled={i === 0} onPress={() => move(i, -1)} />
          <IconButton
            label="↓"
            accessibilityLabel={`Move ${d.title} down`}
            disabled={i === dictionaries.length - 1}
            onPress={() => move(i, 1)}
          />
          <IconButton label="Delete" accessibilityLabel={`Delete ${d.title}`} danger onPress={() => confirmDelete(d)} />
        </View>
      ))}
      <Pressable style={common.button} onPress={onImport} disabled={progress !== null}>
        <Text style={common.buttonText}>
          {progress === null ? 'Import Yomitan dictionary…' : `${progress.stage}… ${Math.round(progress.fraction * 100)}%`}
        </Text>
      </Pressable>

      <BundledDictionarySection />

      <View style={common.separator} />
      <Text style={common.heading}>Anki</Text>
      <Link href="/anki-settings" style={styles.link}>
        Profile, deck, note type and fields
      </Link>

      <View style={common.separator} />
      <Link href="/credits" style={styles.link}>
        Credits and licences
      </Link>
    </ScrollView>
  );
}

/** Download the Bundled Dictionary later (if skipped), or check for a newer build. */
function BundledDictionarySection() {
  const status = useBundledStatus();
  const update = useAvailableUpdate();
  const [checked, setChecked] = useState<boolean | null>(null);
  const installed = getEngine().getBundledDictionary();
  const busy = isBusy(status);

  let label: string;
  let onPress: () => void;
  if (busy) {
    label = status.phase === 'downloading' ? `Downloading… ${Math.round(status.fraction * 100)}%` : 'Installing…';
    onPress = () => {};
  } else if (!installed) {
    label = status.phase === 'error' ? 'Retry downloading the Bundled Dictionary' : 'Download the Bundled Dictionary';
    onPress = () => void installBundledDictionary();
  } else if (update) {
    label = `Download update ${update.version}`;
    onPress = () => void installBundledUpdate();
  } else {
    label = 'Check for Bundled Dictionary updates';
    onPress = () => void checkForBundledUpdate().then(setChecked);
  }

  return (
    <View style={styles.bundled}>
      <Pressable style={common.secondaryButton} onPress={onPress} disabled={busy}>
        <Text style={common.secondaryButtonText}>{label}</Text>
      </Pressable>
      {status.phase === 'error' && <Text style={[common.muted, { color: colors.danger }]}>{status.message}</Text>}
      {checked === false && installed && !update && (
        <Text style={common.muted}>The Bundled Dictionary is up to date (or the check could not reach the internet).</Text>
      )}
    </View>
  );
}

function IconButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      style={styles.iconButton}
    >
      <Text style={[styles.iconButtonText, danger && { color: colors.danger }, disabled && { color: colors.border }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dictionary: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
  dictionaryText: { flex: 1 },
  iconButton: { paddingHorizontal: 8, paddingVertical: 6 },
  iconButtonText: { fontSize: 16, color: colors.accent },
  link: { fontSize: 16, color: colors.accent, paddingVertical: 8 },
  bundled: { gap: 6 },
});
