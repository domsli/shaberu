import type { AnkiConfig } from './anki';
import { ANKI_PLACEHOLDERS } from './anki';
import type { AnkiInfo, AnkiNoteTypeInfo } from './anki-info';

/** How one of Deck or Note Type is entered. */
export type AnkiChoice =
  | { kind: 'text' }
  /** `stale`: the current value is not among the options (renamed or deleted in AnkiMobile). */
  | { kind: 'dropdown'; options: string[]; stale: boolean };

/** What the Anki settings screen shows for a config and the remembered AnkiMobile info. */
export interface AnkiSettingsView {
  deck: AnkiChoice;
  noteType: AnkiChoice;
  /** 'fixed': one row per field of the Note Type, no add/remove/rename. 'editable': today's list. */
  fields: 'fixed' | 'editable';
}

function choice(options: string[], value: string): AnkiChoice {
  if (options.length === 0) return { kind: 'text' };
  return { kind: 'dropdown', options, stale: !options.includes(value) };
}

const unique = (names: string[]) => [...new Set(names)];

/** Every deck in every fetched profile; Shaberu does not choose a profile. */
function allDecks(info: AnkiInfo | null): string[] {
  return unique(info?.profiles.flatMap((p) => p.decks) ?? []);
}

/** Every Note Type in every fetched profile; the first with a given name wins. */
function allNoteTypes(info: AnkiInfo | null): AnkiNoteTypeInfo[] {
  const seen = new Map<string, AnkiNoteTypeInfo>();
  for (const t of info?.profiles.flatMap((p) => p.noteTypes) ?? []) if (!seen.has(t.name)) seen.set(t.name, t);
  return [...seen.values()];
}

/** The field names of the chosen Note Type, or null when they are not known. */
function knownFields(config: AnkiConfig, info: AnkiInfo | null): string[] | null {
  const fields = allNoteTypes(info).find((t) => t.name === config.noteType)?.fields;
  return fields && fields.length > 0 ? fields : null;
}

export function ankiSettingsView(config: AnkiConfig, info: AnkiInfo | null): AnkiSettingsView {
  return {
    deck: choice(allDecks(info), config.deck),
    noteType: choice(
      allNoteTypes(info).map((t) => t.name),
      config.noteType,
    ),
    fields: knownFields(config, info) ? 'fixed' : 'editable',
  };
}

/**
 * Makes the fields exactly the chosen Note Type's fields, in its order, when
 * they are known, keeping templates of same-named fields. Otherwise unchanged.
 */
export function syncAnkiFields(config: AnkiConfig, info: AnkiInfo | null): AnkiConfig {
  const names = knownFields(config, info);
  if (!names) return config;
  return {
    ...config,
    fields: names.map((name) => ({ name, template: config.fields.find((f) => f.name === name)?.template ?? '' })),
  };
}

/** Picks a Note Type; its fields replace the current ones when known. */
export function chooseAnkiNoteType(config: AnkiConfig, info: AnkiInfo | null, noteType: string): AnkiConfig {
  return syncAnkiFields({ ...config, noteType }, info);
}

/** Inserts `{placeholder}` into a field's template at `cursor`, or at the end when unknown. */
export function insertAnkiPlaceholder(
  config: AnkiConfig,
  fieldIndex: number,
  placeholder: (typeof ANKI_PLACEHOLDERS)[number],
  cursor?: number,
): AnkiConfig {
  return {
    ...config,
    fields: config.fields.map((f, i) => {
      if (i !== fieldIndex) return f;
      const at = cursor === undefined ? f.template.length : Math.max(0, Math.min(cursor, f.template.length));
      return { ...f, template: `${f.template.slice(0, at)}{${placeholder}}${f.template.slice(at)}` };
    }),
  };
}

const UNITS: [string, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** The refresh button's text: how old the remembered AnkiMobile info is, or the first-fetch label. */
export function ankiFetchLabel(fetchedAt: number | null, now: number): string {
  if (fetchedAt === null) return 'Fetch from AnkiMobile';
  const age = Math.max(0, now - fetchedAt);
  const unit = UNITS.find(([, ms]) => age >= ms);
  const text = unit
    ? `${Math.floor(age / unit[1])} ${unit[0]}${Math.floor(age / unit[1]) === 1 ? '' : 's'} ago`
    : 'just now';
  return `Fetched from AnkiMobile ${text} · Refresh`;
}
