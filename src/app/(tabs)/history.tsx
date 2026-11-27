import { router } from 'expo-router';
import { useMemo } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { HistoryItem } from '../../engine';
import { getEngine, notifyEngineChanged, useEngineVersion } from '../../services/engine';
import { colors, common } from '../../ui/theme';

export default function HistoryScreen() {
  const version = useEngineVersion();
  const items = useMemo(() => getEngine().listHistory(), [version]);

  function confirmClear() {
    Alert.alert('Clear History?', 'This removes every Entry from History.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          getEngine().clearHistory();
          notifyEngineChanged();
        },
      },
    ]);
  }

  return (
    <View style={common.screen}>
      {items.length > 0 && (
        <Pressable onPress={confirmClear} style={styles.clear} accessibilityRole="button">
          <Text style={styles.clearText}>Clear History</Text>
        </Pressable>
      )}
      <FlatList
        data={items}
        keyExtractor={(i) => `${i.expression}\u0000${i.reading}`}
        renderItem={({ item }) => <Row item={item} />}
        ItemSeparatorComponent={() => <View style={common.separator} />}
        ListEmptyComponent={<Text style={[common.muted, styles.empty]}>Entries you open will appear here.</Text>}
      />
    </View>
  );
}

function Row({ item }: { item: HistoryItem }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}
      onPress={() => router.push({ pathname: '/entry', params: { expression: item.expression, reading: item.reading } })}
    >
      <Text style={styles.expression}>{item.expression}</Text>
      {item.reading !== item.expression && <Text style={styles.reading}>{item.reading}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  clear: { alignSelf: 'flex-end', paddingHorizontal: 16, paddingVertical: 10 },
  clearText: { color: colors.danger, fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  expression: { fontSize: 20, color: colors.text },
  reading: { fontSize: 14, color: colors.muted },
  empty: { padding: 16 },
});
