import { useState } from 'react';
import { ActionSheetIOS, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

/**
 * A dropdown: a row showing the current value that opens a list sheet with a
 * checkmark on the selected option. `value` is listed even if it is not among
 * `options`, so a stale saved value stays visible.
 */
export function Dropdown({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: string;
  options: string[];
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <>
      <Pressable
        style={styles.row}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
      >
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} numberOfLines={1}>
          {value} ⌄
        </Text>
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{label}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={8}>
              <Text style={styles.done}>Cancel</Text>
            </Pressable>
          </View>
          <FlatList
            data={all}
            keyExtractor={(o) => o}
            renderItem={({ item }) => (
              <Pressable
                style={styles.option}
                onPress={() => {
                  setOpen(false);
                  onSelect(item);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: item === value }}
              >
                <Text style={styles.optionText}>{item}</Text>
                {item === value && <Text style={styles.check}>✓</Text>}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}

/** A button that opens the iOS action sheet of `options`; picking one calls `onSelect` with it. */
export function ActionMenu({
  label,
  options,
  onSelect,
}: {
  label: string;
  options: string[];
  onSelect: (value: string) => void;
}) {
  return (
    <Pressable
      hitSlop={8}
      accessibilityRole="button"
      onPress={() =>
        ActionSheetIOS.showActionSheetWithOptions({ title: label, options: [...options, 'Cancel'], cancelButtonIndex: options.length }, (i) => {
          if (i < options.length) onSelect(options[i]);
        })
      }
    >
      <Text style={styles.action}>+ {label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  label: { fontSize: 15, color: colors.text },
  value: { flexShrink: 1, fontSize: 15, color: colors.accent },
  sheet: { flex: 1, backgroundColor: colors.background },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  done: { fontSize: 16, color: colors.accent },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  optionText: { fontSize: 16, color: colors.text },
  check: { fontSize: 16, color: colors.accent },
  action: { fontSize: 14, color: colors.accent },
});
