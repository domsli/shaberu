import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ANKI_PLACEHOLDERS, type AnkiConfig } from '../engine';
import { getEngine } from '../services/engine';
import { colors, common } from '../ui/theme';

const DEFAULT_CONFIG: AnkiConfig = {
  profile: 'User 1',
  deck: 'Default',
  noteType: 'Basic',
  fields: [
    { name: 'Front', template: '{expression}' },
    { name: 'Back', template: '{reading}<br>{glossary}' },
  ],
};

export default function AnkiSettingsScreen() {
  const [config, setConfig] = useState<AnkiConfig>(() => getEngine().getAnkiConfig() ?? DEFAULT_CONFIG);

  const set = (patch: Partial<AnkiConfig>) => setConfig((c) => ({ ...c, ...patch }));
  const setField = (i: number, patch: Partial<AnkiConfig['fields'][number]>) =>
    setConfig((c) => ({ ...c, fields: c.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));

  function save() {
    const trimmed: AnkiConfig = {
      profile: config.profile.trim(),
      deck: config.deck.trim(),
      noteType: config.noteType.trim(),
      fields: config.fields.map((f) => ({ name: f.name.trim(), template: f.template })).filter((f) => f.name),
    };
    if (!trimmed.profile || !trimmed.deck || !trimmed.noteType || trimmed.fields.length === 0) {
      Alert.alert('Incomplete', 'Profile, deck, note type and at least one field are needed.');
      return;
    }
    getEngine().saveAnkiConfig(trimmed);
    router.back();
  }

  return (
    <ScrollView style={common.screen} contentContainerStyle={common.padded} keyboardShouldPersistTaps="handled">
      <Text style={common.muted}>Names must match AnkiMobile exactly.</Text>
      <Labelled label="Profile" value={config.profile} onChange={(profile) => set({ profile })} />
      <Labelled label="Deck" value={config.deck} onChange={(deck) => set({ deck })} />
      <Labelled label="Note type" value={config.noteType} onChange={(noteType) => set({ noteType })} />

      <Text style={[common.heading, styles.section]}>Fields</Text>
      <Text style={common.muted}>
        Placeholders: {ANKI_PLACEHOLDERS.map((p) => `{${p}}`).join(' ')}. HTML is allowed.
      </Text>
      {config.fields.map((f, i) => (
        <View key={i} style={styles.field}>
          <View style={styles.fieldHeader}>
            <TextInput
              style={[styles.input, styles.fieldName]}
              value={f.name}
              onChangeText={(name) => setField(i, { name })}
              placeholder="Field name"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              onPress={() => setConfig((c) => ({ ...c, fields: c.fields.filter((_, j) => j !== i) }))}
              accessibilityLabel={`Remove field ${f.name}`}
              hitSlop={8}
            >
              <Text style={{ color: colors.danger }}>Remove</Text>
            </Pressable>
          </View>
          <TextInput
            style={[styles.input, styles.template]}
            value={f.template}
            onChangeText={(template) => setField(i, { template })}
            placeholder="{expression}"
            autoCapitalize="none"
            autoCorrect={false}
            multiline
          />
        </View>
      ))}
      <Pressable
        style={common.secondaryButton}
        onPress={() => setConfig((c) => ({ ...c, fields: [...c.fields, { name: '', template: '' }] }))}
      >
        <Text style={common.secondaryButtonText}>Add field</Text>
      </Pressable>
      <Pressable style={common.button} onPress={save}>
        <Text style={common.buttonText}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

function Labelled({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.labelled}>
      <Text style={common.muted}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 8 },
  labelled: { gap: 4 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  field: { gap: 6, padding: 10, borderRadius: 10, backgroundColor: colors.surface },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fieldName: { flex: 1 },
  template: { minHeight: 44, fontFamily: 'Menlo' },
});
