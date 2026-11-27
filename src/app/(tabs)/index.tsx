import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ResultGroup } from '../../engine';
import { getEngine, useEngineVersion } from '../../services/engine';
import { DefinitionView } from '../../ui/DefinitionView';
import { colors, common } from '../../ui/theme';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const version = useEngineVersion();
  const result = useMemo(() => getEngine().search(query), [query, version]);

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
  const first = group.dictionaries[0]?.entries[0];
  return (
    <View style={styles.row}>
      <View style={styles.heading}>
        <Text style={styles.expression}>{group.expression}</Text>
        {group.reading !== group.expression && <Text style={styles.reading}>{group.reading}</Text>}
      </View>
      {first?.definitions.slice(0, 3).map((d, i) => (
        <DefinitionView key={i} definition={d} />
      ))}
    </View>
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
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  expression: { fontSize: 22, color: colors.text },
  reading: { fontSize: 15, color: colors.muted },
});
