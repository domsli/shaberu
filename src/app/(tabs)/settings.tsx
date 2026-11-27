import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { getEngine, useEngineVersion } from '../../services/engine';
import { pickAndImportDictionary } from '../../services/import';
import { common } from '../../ui/theme';

export default function SettingsScreen() {
  useEngineVersion();
  const dictionaries = getEngine().listDictionaries();
  const [progress, setProgress] = useState<number | null>(null);

  async function onImport() {
    try {
      setProgress(0);
      await pickAndImportDictionary((p) => setProgress(p.fraction));
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }

  return (
    <ScrollView style={common.screen} contentContainerStyle={common.padded}>
      <Text style={common.heading}>Dictionaries</Text>
      {dictionaries.length === 0 && <Text style={common.muted}>No Dictionaries installed.</Text>}
      {dictionaries.map((d) => (
        <View key={d.id}>
          <Text style={common.body}>{d.title}</Text>
          <Text style={common.muted}>{d.revision}</Text>
        </View>
      ))}
      <Pressable style={common.button} onPress={onImport} disabled={progress !== null}>
        <Text style={common.buttonText}>
          {progress === null ? 'Import Yomitan dictionary…' : `Importing… ${Math.round(progress * 100)}%`}
        </Text>
      </Pressable>
    </ScrollView>
  );
}
