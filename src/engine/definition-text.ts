import type { Definition } from './types';

/** Plain text of a definition, used to index Reverse Search. */
export function definitionText(definition: Definition): string {
  if (definition.type === 'text') return definition.text;
  return '';
}

const MAX_MEANING_LENGTH = 80;

/**
 * Normalises one meaning (or an English Query) for whole-meaning comparison:
 * lower case, without parenthesised notes, a leading "to", or surrounding
 * punctuation.
 */
export function normaliseMeaning(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]|（[^）]*）/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^to /, '')
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '');
}

/**
 * The individual meanings in a definition's text: each line, split on
 * semicolons, normalised. Long sentences (e.g. examples) are skipped since a
 * Query can never be their whole meaning.
 */
export function meaningsOf(text: string): string[] {
  const out = new Set<string>();
  for (const part of text.split(/[\n;；]/)) {
    if (part.length > MAX_MEANING_LENGTH) continue;
    const m = normaliseMeaning(part);
    if (m.length > 0) out.add(m);
  }
  return [...out];
}

/**
 * An FTS5 MATCH expression for an English Query: its words as one phrase, so
 * matching is whole-word. Returns null if the Query has no words.
 */
export function ftsPhrase(query: string): string | null {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!words) return null;
  return `"${words.join(' ')}"`;
}
