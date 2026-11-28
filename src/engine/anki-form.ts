import type { AnkiConfig } from './anki';
import { ANKI_PLACEHOLDERS } from './anki';
import type { AnkiInfo, AnkiProfileInfo } from './anki-info';

/** How one of Profile, Deck or Note Type is entered. */
export type AnkiChoice =
  | { kind: 'text' }
  /** `stale`: the current value is not among the options (renamed or deleted in AnkiMobile). */
  | { kind: 'dropdown'; options: string[]; stale: boolean };

/** What the Anki settings screen shows for a config and the remembered AnkiMobile info. */
export interface AnkiSettingsView {
  profile: AnkiChoice;
  deck: AnkiChoice;
  noteType: AnkiChoice;
  /** 'fixed': one row per field of the Note Type, no add/remove/rename. 'editable': today's list. */
  fields: 'fixed' | 'editable';
}

function choice(options: string[], value: string): AnkiChoice {
  if (options.length === 0) return { kind: 'text' };
  return { kind: 'dropdown', options, stale: !options.includes(value) };
}

function profileOf(config: AnkiConfig, info: AnkiInfo | null): AnkiProfileInfo | undefined {
  return info?.profiles.find((p) => p.name === config.profile);
}

/** The field names of the chosen Note Type, or null when they are not known. */
function knownFields(config: AnkiConfig, info: AnkiInfo | null): string[] | null {
  const fields = profileOf(config, info)?.noteTypes.find((t) => t.name === config.noteType)?.fields;
  return fields && fields.length > 0 ? fields : null;
}

export function ankiSettingsView(config: AnkiConfig, info: AnkiInfo | null): AnkiSettingsView {
  const profile = profileOf(config, info);
  return {
    profile: choice(info?.profiles.map((p) => p.name) ?? [], config.profile),
    deck: profile ? choice(profile.decks, config.deck) : { kind: 'text' },
    noteType: profile
      ? choice(
          profile.noteTypes.map((t) => t.name),
          config.noteType,
        )
      : { kind: 'text' },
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

/**
 * Picks a profile. Deck and Note Type are kept when the new profile has them,
 * otherwise reset to its first entry.
 */
export function chooseAnkiProfile(config: AnkiConfig, info: AnkiInfo | null, profile: string): AnkiConfig {
  const next = info?.profiles.find((p) => p.name === profile);
  const moved = { ...config, profile };
  if (!next) return moved;
  const deck = next.decks.includes(config.deck) ? config.deck : (next.decks[0] ?? config.deck);
  const noteType = next.noteTypes.some((t) => t.name === config.noteType)
    ? config.noteType
    : (next.noteTypes[0]?.name ?? config.noteType);
  return chooseAnkiNoteType({ ...moved, deck }, info, noteType);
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
