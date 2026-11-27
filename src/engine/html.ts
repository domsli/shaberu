import type { Definition, StructuredContent, StructuredContentElement } from './types';

/** Tags kept when serialising structured content to HTML for Anki. Images are always removed. */
const ALLOWED_TAGS = new Set([
  'span', 'div', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
  'ruby', 'rt', 'rp', 'br', 'a', 'details', 'summary', 'p', 'b', 'i', 'em', 'strong', 'sub', 'sup',
]);
const VOID_TAGS = new Set(['br']);

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cssName(property: string): string {
  return property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function styleAttribute(style: Record<string, string | number> | undefined): string {
  if (!style) return '';
  const parts = Object.entries(style)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
    // Yomitan gives unitless numbers in em, except for font weight.
    .map(([k, v]) => `${cssName(k)}: ${typeof v === 'number' && k !== 'fontWeight' ? `${v}em` : v}`);
  return parts.length > 0 ? ` style="${escapeHtml(parts.join('; '))}"` : '';
}

function elementToHtml(node: StructuredContentElement): string {
  if (node.tag === 'img') return '';
  const inner = node.content !== undefined ? structuredContentToHtml(node.content) : '';
  if (!ALLOWED_TAGS.has(node.tag)) return inner;
  let attributes = styleAttribute(node.style);
  if (typeof node.lang === 'string') attributes += ` lang="${escapeHtml(node.lang)}"`;
  if (typeof node.title === 'string') attributes += ` title="${escapeHtml(node.title)}"`;
  if (node.tag === 'a' && typeof node.href === 'string' && /^https?:\/\//.test(node.href)) {
    attributes += ` href="${escapeHtml(node.href)}"`;
  }
  if (VOID_TAGS.has(node.tag)) return `<${node.tag}${attributes}>`;
  return `<${node.tag}${attributes}>${inner}</${node.tag}>`;
}

/** Serialises Yomitan structured content to HTML, without images. */
export function structuredContentToHtml(content: StructuredContent): string {
  if (typeof content === 'string') return escapeHtml(content);
  if (Array.isArray(content)) return content.map(structuredContentToHtml).join('');
  if (content && typeof content === 'object' && typeof content.tag === 'string') return elementToHtml(content);
  return '';
}

function definitionToHtml(definition: Definition): string {
  if (definition.type === 'text') return escapeHtml(definition.text);
  if (definition.type === 'structured-content') return structuredContentToHtml(definition.content);
  return '';
}

/** HTML for a list of definitions, for Anki fields. Image definitions are dropped. */
export function definitionsToHtml(definitions: Definition[]): string {
  const parts = definitions.map(definitionToHtml).filter((h) => h.length > 0);
  if (parts.length <= 1) return parts[0] ?? '';
  return `<ol>${parts.map((p) => `<li>${p}</li>`).join('')}</ol>`;
}
