import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ResultGroup } from '../../engine';
import { getEngine, useEngineVersion } from '../../services/engine';
import { BundledUpdateNotice } from '../../ui/BundledUpdateNotice';
import { DefinitionSummary } from '../../ui/DefinitionView';
import { NoDictionaryGate } from '../../ui/NoDictionaryGate';
import { colors, common } from '../../ui/theme';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const version = useEngineVersion();
  const result = useMemo(() => getEngine().search(query), [query, version]);
  const hasDictionary = useMemo(() => getEngine().listDictionaries().length > 0, [version]);

  if (!hasDictionary) return <NoDictionaryGate />;

  return (
    <View style={common.screen}>
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder="Search in Japanese or English"
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      <BundledUpdateNotice />
      <FlatList
        data={result.groups}
        keyExtractor={(g) => `${g.expression}\u0000${g.reading}`}
        renderItem={({ item }) => <ResultRow group={item} />}
        ItemSeparatorComponent={() => <View style={common.separator} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />
    </View>
  );
}

function ResultRow({ group }: { group: ResultGroup }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => router.push({ pathname: '/entry', params: { expression: group.expression, reading: group.reading } })}
    >
      <View style={styles.heading}>
        <Text style={styles.expression}>{group.expression}</Text>
        {group.reading !== group.expression && <Text style={styles.reading}>{group.reading}</Text>}
        {group.mined && (
          <Text style={styles.mined} accessibilityLabel="Mined">
            ✓
          </Text>
        )}
      </View>
      {/* Each Dictionary's definitions, stacked in the user's priority order. */}
      {group.dictionaries.map((d) => (
        <View key={d.dictionaryId}>
          {group.dictionaries.length > 1 && <Text style={styles.dictionaryTitle}>{d.dictionaryTitle}</Text>}
          {d.entries[0]?.definitions.slice(0, 2).map((def, i) => <DefinitionSummary key={i} definition={def} />)}
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: {
    margin: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
    fontSize: 17,
    color: colors.text,
  },
  row: { paddingHorizontal: 16, paddingVertical: 10, gap: 4 },
  pressed: { backgroundColor: colors.surface },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  expression: { fontSize: 22, color: colors.text },
  reading: { fontSize: 15, color: colors.muted },
  mined: { fontSize: 15, color: colors.mined, fontWeight: '700' },
  dictionaryTitle: { fontSize: 11, color: colors.muted, textTransform: 'uppercase', marginTop: 2 },
});
