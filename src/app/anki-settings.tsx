import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  ANKI_PLACEHOLDERS,
  ankiFetchLabel,
  ankiSettingsView,
  chooseAnkiNoteType,
  chooseAnkiProfile,
  insertAnkiPlaceholder,
  syncAnkiFields,
  type AnkiChoice,
  type AnkiConfig,
  type AnkiInfo,
} from '../engine';
import { fetchAnkiInfo } from '../services/anki-info';
import { getEngine } from '../services/engine';
import { ActionMenu, Dropdown } from '../ui/Dropdown';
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

type Placeholder = (typeof ANKI_PLACEHOLDERS)[number];

export default function AnkiSettingsScreen() {
  // Opening settings only reads what was remembered; it never fetches.
  const remembered = useRef(getEngine().getAnkiInfo()).current;
  const [info, setInfo] = useState<AnkiInfo | null>(remembered?.info ?? null);
  const [fetchedAt, setFetchedAt] = useState<number | null>(remembered?.fetchedAt ?? null);
  const [config, setConfig] = useState<AnkiConfig>(() =>
    syncAnkiFields(getEngine().getAnkiConfig() ?? DEFAULT_CONFIG, remembered?.info ?? null),
  );
  const [fetching, setFetching] = useState(false);
  // Where the cursor is in each field's template; unknown until the template has been focused.
  const cursors = useRef<Record<number, number>>({});
  const view = ankiSettingsView(config, info);

  const set = (patch: Partial<AnkiConfig>) => setConfig((c) => ({ ...c, ...patch }));
  const setField = (i: number, patch: Partial<AnkiConfig['fields'][number]>) =>
    setConfig((c) => ({ ...c, fields: c.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));

  function insertPlaceholder(i: number, placeholder: Placeholder) {
    const template = config.fields[i].template;
    const cursor = cursors.current[i];
    setConfig(insertAnkiPlaceholder(config, i, placeholder, cursor));
    cursors.current[i] = Math.min(cursor ?? template.length, template.length) + placeholder.length + 2;
  }

  async function fetchFromAnki() {
    setFetching(true);
    try {
      const result = await fetchAnkiInfo();
      if (!result) {
        Alert.alert(
          'Nothing received from AnkiMobile',
          'Shaberu could not read the profiles, decks and Note Types from AnkiMobile. Type the names by hand instead.',
        );
        return;
      }
      getEngine().saveAnkiInfo(result);
      setInfo(result);
      setFetchedAt(Date.now());
      setConfig((c) =>
        result.profiles.some((p) => p.name === c.profile)
          ? syncAnkiFields(c, result)
          : chooseAnkiProfile(c, result, result.profiles[0].name),
      );
    } catch {
      Alert.alert('AnkiMobile not found', 'Install AnkiMobile, or type the names by hand.');
    } finally {
      setFetching(false);
    }
  }

  function save() {
    const trimmed: AnkiConfig = {
      profile: config.profile.trim(),
      deck: config.deck.trim(),
      noteType: config.noteType.trim(),
      fields: config.fields.map((f) => ({ name: f.name.trim(), template: f.template })).filter((f) => f.name),
    };
    if (!trimmed.profile || !trimmed.deck || !trimmed.noteType || trimmed.fields.length === 0) {
      Alert.alert('Incomplete', 'Profile, deck, Note Type and at least one field are needed.');
      return;
    }
    getEngine().saveAnkiConfig(trimmed);
    router.back();
  }

  const fixed = view.fields === 'fixed';
  const chooseNoteType = (noteType: string) => setConfig(chooseAnkiNoteType(config, info, noteType));
  return (
    <ScrollView
      style={common.screen}
      contentContainerStyle={common.padded}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
    >
      <Pressable style={common.secondaryButton} onPress={fetchFromAnki} disabled={fetching}>
        <Text style={common.secondaryButtonText}>
          {fetching ? 'Waiting for AnkiMobile…' : ankiFetchLabel(fetchedAt, Date.now())}
        </Text>
      </Pressable>
      {!info && <Text style={common.muted}>Or type the names; they must match AnkiMobile exactly.</Text>}
      <Setting
        label="Profile"
        value={config.profile}
        choice={view.profile}
        onChange={(profile) => set({ profile })}
        onSelect={(profile) => setConfig(chooseAnkiProfile(config, info, profile))}
      />
      <Setting
        label="Deck"
        value={config.deck}
        choice={view.deck}
        onChange={(deck) => set({ deck })}
        onSelect={(deck) => set({ deck })}
      />
      <Setting
        label="Note Type"
        value={config.noteType}
        choice={view.noteType}
        onChange={chooseNoteType}
        onSelect={chooseNoteType}
      />

      <Text style={[common.heading, styles.section]}>Fields</Text>
      <Text style={common.muted}>
        {fixed ? 'The fields of this Note Type. ' : ''}Templates use placeholders such as {'{expression}'}. HTML is
        allowed.
      </Text>
      {config.fields.map((f, i) => (
        <View key={fixed ? f.name : i} style={styles.field}>
          <View style={styles.fieldHeader}>
            {fixed ? (
              <Text style={[styles.fieldName, styles.fixedName]}>{f.name}</Text>
            ) : (
              <TextInput
                style={[styles.input, styles.fieldName]}
                value={f.name}
                onChangeText={(name) => setField(i, { name })}
                placeholder="Field name"
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}
            <ActionMenu
              label="Placeholder"
              options={ANKI_PLACEHOLDERS.map((p) => `{${p}}`)}
              onSelect={(p) => insertPlaceholder(i, p.slice(1, -1) as Placeholder)}
            />
            {!fixed && (
              <Pressable
                onPress={() => {
                  cursors.current = {};
                  setConfig((c) => ({ ...c, fields: c.fields.filter((_, j) => j !== i) }));
                }}
                accessibilityLabel={`Remove field ${f.name}`}
                hitSlop={8}
              >
                <Text style={{ color: colors.danger }}>Remove</Text>
              </Pressable>
            )}
          </View>
          <TextInput
            style={[styles.input, styles.template]}
            value={f.template}
            onChangeText={(template) => setField(i, { template })}
            onSelectionChange={(e) => (cursors.current[i] = e.nativeEvent.selection.start)}
            placeholder="{expression}"
            autoCapitalize="none"
            autoCorrect={false}
            multiline
          />
        </View>
      ))}
      {!fixed && (
        <Pressable
          style={common.secondaryButton}
          onPress={() => setConfig((c) => ({ ...c, fields: [...c.fields, { name: '', template: '' }] }))}
        >
          <Text style={common.secondaryButtonText}>Add field</Text>
        </Pressable>
      )}
      <Pressable style={common.button} onPress={save}>
        <Text style={common.buttonText}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

/** One of Profile, Deck or Note Type: a native pop-up menu when AnkiMobile's choices are known, else a text field. */
function Setting({
  label,
  value,
  choice,
  onChange,
  onSelect,
}: {
  label: string;
  value: string;
  choice: AnkiChoice;
  onChange: (v: string) => void;
  onSelect: (v: string) => void;
}) {
  if (choice.kind === 'text') return <Labelled label={label} value={value} onChange={onChange} />;
  return (
    <View style={styles.labelled}>
      <Dropdown label={label} value={value} options={choice.options} onSelect={onSelect} />
      {choice.stale && <Text style={styles.warning}>“{value}” is not in AnkiMobile.</Text>}
    </View>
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
  warning: { fontSize: 13, color: colors.danger },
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
  fixedName: { fontSize: 15, fontWeight: '600', color: colors.text },
  template: { minHeight: 44, fontFamily: 'Menlo' },
});
