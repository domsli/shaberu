import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { youglishUrl, type Tag } from '../engine';
import { addToAnki } from '../services/anki';
import { getEngine, notifyEngineChanged, useEngineVersion } from '../services/engine';
import { DefinitionView } from '../ui/DefinitionView';
import { PitchAccentView } from '../ui/PitchAccentView';
import { colors, common } from '../ui/theme';

export default function EntryScreen() {
  const params = useLocalSearchParams<{ expression: string; reading: string }>();
  const expression = String(params.expression ?? '');
  const reading = String(params.reading ?? expression);
  const version = useEngineVersion();
  const entry = useMemo(() => getEngine().getEntry(expression, reading), [expression, reading, version]);
  const found = entry !== null;

  useEffect(() => {
    if (!found) return;
    getEngine().recordHistory(expression, reading);
    notifyEngineChanged();
  }, [expression, reading, found]);

  if (!entry) {
    return (
      <View style={[common.screen, common.padded]}>
        <Stack.Screen options={{ title: expression }} />
        <Text style={common.muted}>No installed Dictionary has this Entry any more.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={common.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: entry.expression }} />
      <View style={styles.header}>
        <Text style={styles.expression} selectable>
          {entry.expression}
        </Text>
        {entry.reading !== entry.expression && (
          <Text style={styles.reading} selectable>
            {entry.reading}
          </Text>
        )}
        {entry.mined && <Text style={styles.mined}>✓ Mined</Text>}
      </View>

      <PitchAccentView pitches={entry.pitches} />

      <View style={styles.actions}>
        <Pressable style={[common.button, styles.action]} accessibilityRole="button" onPress={() => addToAnki(entry)}>
          <Text style={common.buttonText}>{entry.mined ? 'Add to Anki again' : 'Add to Anki'}</Text>
        </Pressable>
        <Pressable
          style={[common.secondaryButton, styles.action]}
          accessibilityRole="link"
          onPress={() => WebBrowser.openBrowserAsync(youglishUrl(entry.expression))}
        >
          <Text style={common.secondaryButtonText}>Hear it on YouGlish</Text>
        </Pressable>
      </View>

      {entry.frequencies.length > 0 && (
        <View style={styles.tags}>
          {entry.frequencies.map((f, i) => (
            <Text key={i} style={styles.tag}>
              {f.dictionaryTitle}: {f.displayValue}
            </Text>
          ))}
        </View>
      )}

      {entry.dictionaries.map((d) => (
        <View key={d.dictionaryId} style={styles.dictionary}>
          <Text style={styles.dictionaryTitle}>{d.dictionaryTitle}</Text>
          {d.entries.map((e, i) => (
            <View key={i} style={styles.entry}>
              <Tags tags={[...e.termTags, ...e.definitionTags]} />
              {e.definitions.map((def, j) => (
                <DefinitionView key={j} definition={def} dictionaryId={d.dictionaryId} />
              ))}
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

function Tags({ tags }: { tags: Tag[] }) {
  if (tags.length === 0) return null;
  return (
    <View style={styles.tags}>
      {tags.map((t, i) => (
        <Text key={i} style={styles.tag} accessibilityHint={t.notes}>
          {t.notes || t.name}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 48 },
  header: { gap: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  expression: { fontSize: 34, color: colors.text },
  reading: { fontSize: 18, color: colors.muted },
  mined: { fontSize: 14, color: colors.mined, fontWeight: '600' },
  dictionary: { gap: 8 },
  dictionaryTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  entry: { gap: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    fontSize: 12,
    color: colors.muted,
    backgroundColor: colors.surface,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
