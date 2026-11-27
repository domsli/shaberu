/**
 * Parsing of the JSON AnkiMobile puts on the pasteboard (type
 * net.ankimobile.json) in answer to `infoForAdding`.
 *
 * AnkiMobile does not document the payload's shape, and the hands-on test
 * (issue #3) has not recorded it yet, so this parser accepts the plausible
 * shapes: a `profiles` list (or a bare list) of profiles, each with decks and
 * note types given as names or as objects with a `name`.
 */
export interface AnkiNoteTypeInfo {
  name: string;
  fields: string[];
}

export interface AnkiProfileInfo {
  name: string;
  decks: string[];
  noteTypes: AnkiNoteTypeInfo[];
}

export interface AnkiInfo {
  profiles: AnkiProfileInfo[];
}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

function nameOf(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (isObject(v) && typeof v.name === 'string') return v.name;
  return null;
}

function names(v: unknown): string[] {
  return Array.isArray(v) ? v.map(nameOf).filter((n): n is string => n !== null) : [];
}

function firstOf(o: Json, keys: string[]): unknown {
  for (const k of keys) if (k in o) return o[k];
  return undefined;
}

function noteType(v: unknown): AnkiNoteTypeInfo | null {
  const name = nameOf(v);
  if (name === null) return null;
  const fields = isObject(v) ? names(firstOf(v, ['fields', 'fieldNames', 'flds'])) : [];
  return { name, fields };
}

function profile(v: unknown): AnkiProfileInfo | null {
  if (!isObject(v)) return null;
  const name = firstOf(v, ['name', 'profile', 'profileName']);
  const decks = names(firstOf(v, ['decks', 'deckNames']));
  const types = firstOf(v, ['notetypes', 'noteTypes', 'models', 'note_types']);
  const noteTypes = Array.isArray(types) ? types.map(noteType).filter((t): t is AnkiNoteTypeInfo => t !== null) : [];
  if (typeof name !== 'string' && decks.length === 0 && noteTypes.length === 0) return null;
  return { name: typeof name === 'string' ? name : '', decks, noteTypes };
}

/** Parses infoForAdding JSON, or returns null if it is missing or unrecognisable. */
export function parseAnkiInfo(json: string | null | undefined): AnkiInfo | null {
  if (!json) return null;
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const list = Array.isArray(data) ? data : isObject(data) ? firstOf(data, ['profiles', 'profileList']) : undefined;
  if (!Array.isArray(list)) return null;
  const profiles = list.map(profile).filter((p): p is AnkiProfileInfo => p !== null);
  return profiles.length > 0 ? { profiles } : null;
}
