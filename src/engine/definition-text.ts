import { containsJapanese } from './kana';
import type { Definition, StructuredContent } from './types';

/** Elements that start a new line in extracted text. */
const BLOCK_TAGS = new Set(['div', 'li', 'ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'details', 'summary', 'p']);
/** Elements whose text is never part of the definition's meaning. */
const SKIPPED_TAGS = new Set(['rt', 'rp', 'img']);

function isMetadata(data: Record<string, string> | undefined): boolean {
  // Jitendex and similar dictionaries mark tag badges (part of speech, field,
  // dialect...) with data-class="tag"; they are not meanings.
  return data?.class === 'tag';
}

function collectText(node: StructuredContent, out: string[]): void {
  if (typeof node === 'string') {
    out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, out);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const tag = typeof node.tag === 'string' ? node.tag : '';
  if (SKIPPED_TAGS.has(tag) || isMetadata(node.data)) return;
  if (tag === 'br') {
    out.push('\n');
    return;
  }
  const block = BLOCK_TAGS.has(tag);
  if (block) out.push('\n');
  if (node.content !== undefined) collectText(node.content, out);
  if (tag === 'td' || tag === 'th') out.push(' ');
  if (block) out.push('\n');
}

/** Plain text of structured content: block elements become separate lines. */
export function structuredContentText(content: StructuredContent): string {
  const out: string[] = [];
  collectText(content, out);
  return out
    .join('')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/** Plain text of a definition, used to index Reverse Search. */
export function definitionText(definition: Definition): string {
  if (definition.type === 'text') return definition.text;
  if (definition.type === 'structured-content') return structuredContentText(definition.content);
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
 * semicolons, normalised. Long sentences (e.g. examples) and Japanese text are
 * skipped since an English Query can never be their whole meaning.
 */
export function meaningsOf(text: string): string[] {
  const out = new Set<string>();
  for (const part of text.split(/[\n;；]/)) {
    if (part.length > MAX_MEANING_LENGTH || containsJapanese(part)) continue;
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
