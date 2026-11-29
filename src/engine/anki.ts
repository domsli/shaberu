import { definitionsToHtml, escapeHtml } from './html';
import type { DictionaryDefinitions, ResultGroup } from './types';
import { youglishUrl } from './youglish';

/**
 * Where Notes go in AnkiMobile, and how each field of the note type is filled.
 * There is no profile: AnkiMobile only adds to the profile that is open, so Shaberu
 * does not name one.
 */
export interface AnkiConfig {
  deck: string;
  noteType: string;
  /** Each field of the note type, with a template using {placeholders}. */
  fields: { name: string; template: string }[];
}

export const ANKI_PLACEHOLDERS = [
  'expression',
  'reading',
  'glossary',
  'glossary-all',
  'pitch',
  'frequency',
  'youglish-url',
] as const;

type Placeholder = (typeof ANKI_PLACEHOLDERS)[number];

const CALLBACK_PATH = 'anki-added';

function dictionaryHtml(d: DictionaryDefinitions): string {
  return definitionsToHtml(d.entries.flatMap((e) => e.definitions));
}

function placeholderValues(group: ResultGroup): Record<Placeholder, string> {
  const pitch = group.pitches[0];
  return {
    expression: group.expression,
    reading: group.reading,
    // The highest-priority Dictionary's definitions.
    glossary: group.dictionaries[0] ? dictionaryHtml(group.dictionaries[0]) : '',
    'glossary-all': group.dictionaries
      .map((d) => `<div><i>(${escapeHtml(d.dictionaryTitle)})</i> ${dictionaryHtml(d)}</div>`)
      .join(''),
    pitch: pitch ? pitch.positions.map((p) => `${pitch.reading} [${p.position}]`).join(', ') : '',
    frequency: group.frequencies[0]?.displayValue ?? '',
    'youglish-url': youglishUrl(group.expression),
  };
}

/** Fills a field template's {placeholders}; unknown placeholders are left as written. */
export function fillTemplate(template: string, group: ResultGroup): string {
  const values = placeholderValues(group);
  return template.replace(/\{([a-z-]+)\}/g, (match, name: string) =>
    name in values ? values[name as Placeholder] : match,
  );
}

/** The deep link AnkiMobile opens after adding a Note: back into Shaberu with the pair. */
export function ankiCallbackUrl(expression: string, reading: string): string {
  const e = encodeURIComponent(expression);
  const r = encodeURIComponent(reading);
  return `shaberu://${CALLBACK_PATH}?expression=${e}&reading=${r}`;
}

/** Parses AnkiMobile's success callback (full URL or path), or returns null for other links. */
export function parseAnkiCallback(url: string): { expression: string; reading: string } | null {
  const match = /^(?:shaberu:\/\/|\/)anki-added\?(.*)$/.exec(url);
  if (!match) return null;
  const params = new Map<string, string>();
  for (const pair of match[1].split('&')) {
    const i = pair.indexOf('=');
    if (i < 0) continue;
    try {
      params.set(decodeURIComponent(pair.slice(0, i)), decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' ')));
    } catch {
      return null;
    }
  }
  const expression = params.get('expression');
  const reading = params.get('reading');
  return expression && reading ? { expression, reading } : null;
}

/**
 * The `anki://x-callback-url/addnote` URL that adds a Note for this Entry via
 * AnkiMobile. `allowDuplicate` adds dupes=1, for a re-add the user confirmed.
 */
export function buildAddNoteUrl(
  group: ResultGroup,
  config: AnkiConfig,
  options: { allowDuplicate?: boolean } = {},
): string {
  const params: [string, string][] = [
    ['type', config.noteType],
    ['deck', config.deck],
    ...config.fields.map(({ name, template }): [string, string] => [`fld${name}`, fillTemplate(template, group)]),
  ];
  if (options.allowDuplicate) params.push(['dupes', '1']);
  params.push(['x-success', ankiCallbackUrl(group.expression, group.reading)]);
  const query = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `anki://x-callback-url/addnote?${query}`;
}
