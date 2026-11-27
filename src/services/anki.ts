import { router } from 'expo-router';
import { Alert, Linking } from 'react-native';
import { buildAddNoteUrl, type ResultGroup } from '../engine';
import { getEngine } from './engine';

async function open(group: ResultGroup, allowDuplicate: boolean): Promise<void> {
  const config = getEngine().getAnkiConfig();
  if (!config) return;
  const url = buildAddNoteUrl(group, config, { allowDuplicate });
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('AnkiMobile not found', 'Install AnkiMobile to send Notes to Anki.');
  }
}

/**
 * Sends a Note for this Entry to AnkiMobile. The pair becomes Mined only when
 * AnkiMobile's success callback comes back (see app/+native-intent.tsx).
 * Warns first if the pair is already Mined.
 */
export function addToAnki(group: ResultGroup): void {
  const config = getEngine().getAnkiConfig();
  if (!config || config.fields.length === 0) {
    Alert.alert('Set up Anki first', 'Choose the profile, deck, note type and fields Notes should use.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Anki settings', onPress: () => router.push('/anki-settings') },
    ]);
    return;
  }
  if (getEngine().isMined(group.expression, group.reading)) {
    Alert.alert('Already Mined', `You have already sent ${group.expression} to Anki. Add it again?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add anyway', onPress: () => void open(group, true) },
    ]);
    return;
  }
  void open(group, false);
}
