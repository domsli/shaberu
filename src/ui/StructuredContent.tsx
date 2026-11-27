import { Component, type ReactNode } from 'react';
import { Linking, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { structuredContentText, type StructuredContent, type StructuredContentElement } from '../engine';
import { MediaImage } from './MediaImage';
import { colors, common } from './theme';

/**
 * Renders Yomitan structured content as native views. Block elements become
 * Views; inline elements become nested Text. Anything unsupported falls back
 * to its text, and a render error falls back to the plain text of the whole
 * definition, so content is never lost.
 */
export function StructuredContentView({ content, dictionaryId }: { content: StructuredContent; dictionaryId: string }) {
  return (
    <TextFallback content={content}>
      <View style={styles.block}>{renderBlockChildren(content, { dictionaryId, ordered: false }, 'r')}</View>
    </TextFallback>
  );
}

class TextFallback extends Component<{ content: StructuredContent; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    let text = '';
    try {
      text = structuredContentText(this.props.content);
    } catch {
      text = '';
    }
    return <Text style={common.body}>{text}</Text>;
  }
}

interface Ctx {
  dictionaryId: string;
  ordered: boolean;
}

const BLOCK_TAGS = new Set(['div', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'details', 'summary', 'p', 'img']);

function isElement(node: StructuredContent): node is StructuredContentElement {
  return !!node && typeof node === 'object' && !Array.isArray(node);
}

function isBlock(node: StructuredContent): boolean {
  if (Array.isArray(node)) return node.some(isBlock);
  if (!isElement(node)) return false;
  if (BLOCK_TAGS.has(node.tag)) return true;
  // An inline element that contains blocks has to be laid out as a block.
  return node.content !== undefined && isBlock(node.content);
}

function children(node: StructuredContent | undefined): StructuredContent[] {
  if (node === undefined || node === null) return [];
  return Array.isArray(node) ? node : [node];
}

/** Renders a list of nodes in a block context, grouping runs of inline nodes into one Text. */
function renderBlockChildren(node: StructuredContent | undefined, ctx: Ctx, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let run: StructuredContent[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const k = `${key}.t${out.length}`;
    out.push(
      <Text key={k} style={common.body}>
        {run.map((n, i) => renderInline(n, ctx, `${k}.${i}`))}
      </Text>,
    );
    run = [];
  };
  children(node).forEach((child, i) => {
    if (isBlock(child)) {
      flush();
      out.push(renderBlock(child as StructuredContentElement, ctx, `${key}.${i}`));
    } else {
      run.push(child);
    }
  });
  flush();
  return out;
}

function renderBlock(node: StructuredContentElement | StructuredContent[], ctx: Ctx, key: string): ReactNode {
  if (Array.isArray(node)) return <View key={key}>{renderBlockChildren(node, ctx, key)}</View>;
  const style = [blockStyleFor(node)];
  switch (node.tag) {
    case 'img':
      return (
        <MediaImage
          key={key}
          dictionaryId={ctx.dictionaryId}
          path={String(node.path ?? '')}
          width={node.width}
          height={node.height}
          sizeUnits={node.sizeUnits}
          alt={typeof node.alt === 'string' ? node.alt : typeof node.title === 'string' ? node.title : undefined}
        />
      );
    case 'ul':
    case 'ol': {
      const inner = { ...ctx, ordered: node.tag === 'ol' };
      let n = 0;
      return (
        <View key={key} style={[styles.list, ...style]}>
          {children(node.content).map((child, i) => {
            if (isElement(child) && child.tag === 'li') {
              n++;
              return (
                <View key={`${key}.${i}`} style={styles.listItem}>
                  <Text style={[common.body, styles.marker]}>{inner.ordered ? `${n}.` : '•'}</Text>
                  <View style={styles.listItemBody}>{renderBlockChildren(child.content, inner, `${key}.${i}`)}</View>
                </View>
              );
            }
            return <View key={`${key}.${i}`}>{renderBlockChildren(child, inner, `${key}.${i}`)}</View>;
          })}
        </View>
      );
    }
    case 'table':
    case 'thead':
    case 'tbody':
    case 'tfoot':
      return (
        <View key={key} style={[node.tag === 'table' ? styles.table : null, ...style]}>
          {children(node.content).map((child, i) =>
            isElement(child) ? renderBlock(child, ctx, `${key}.${i}`) : null,
          )}
        </View>
      );
    case 'tr':
      return (
        <View key={key} style={[styles.row, ...style]}>
          {children(node.content).map((cell, i) => (
            <View key={`${key}.${i}`} style={[styles.cell, isElement(cell) && cell.tag === 'th' ? styles.headerCell : null]}>
              {renderBlockChildren(isElement(cell) ? cell.content : cell, ctx, `${key}.${i}`)}
            </View>
          ))}
        </View>
      );
    default:
      return (
        <View key={key} style={style}>
          {renderBlockChildren(node.content, ctx, key)}
        </View>
      );
  }
}

function renderInline(node: StructuredContent, ctx: Ctx, key: string): ReactNode {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map((n, i) => renderInline(n, ctx, `${key}.${i}`));
  if (!isElement(node)) return null;
  const inner = (n: StructuredContent | undefined) => children(n).map((c, i) => renderInline(c, ctx, `${key}.${i}`));
  switch (node.tag) {
    case 'br':
      return '\n';
    case 'ruby': {
      // React Native has no ruby layout: show the base text with its reading after it.
      const base: StructuredContent[] = [];
      const readings: StructuredContent[] = [];
      for (const c of children(node.content)) {
        if (isElement(c) && c.tag === 'rt') readings.push(c.content ?? '');
        else if (!(isElement(c) && c.tag === 'rp')) base.push(c);
      }
      return (
        <Text key={key}>
          {inner(base)}
          {readings.length > 0 && <Text style={styles.ruby}>（{inner(readings)}）</Text>}
        </Text>
      );
    }
    case 'rt':
    case 'rp':
      return null;
    case 'a': {
      const href = typeof node.href === 'string' ? node.href : '';
      const external = /^https?:\/\//.test(href);
      return (
        <Text key={key} style={[styles.link, inlineStyleFor(node)]} onPress={external ? () => Linking.openURL(href) : undefined}>
          {inner(node.content)}
        </Text>
      );
    }
    default:
      return (
        <Text key={key} style={inlineStyleFor(node)}>
          {inner(node.content)}
        </Text>
      );
  }
}

function isBadge(node: StructuredContentElement): boolean {
  const content = node.data?.content;
  return node.data?.class === 'tag' || (typeof content === 'string' && content.endsWith('-info'));
}

function fontSize(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return undefined;
  const named: Record<string, number> = { 'xx-small': 9, 'x-small': 10, small: 13, smaller: 13, medium: 15, large: 18, larger: 18, 'x-large': 20 };
  if (value in named) return named[value];
  const em = /^([\d.]+)em$/.exec(value);
  if (em) return parseFloat(em[1]) * 15;
  const pct = /^([\d.]+)%$/.exec(value);
  if (pct) return (parseFloat(pct[1]) / 100) * 15;
  const px = /^([\d.]+)px$/.exec(value);
  return px ? parseFloat(px[1]) : undefined;
}

/** The safe subset of Yomitan's style properties that maps onto React Native text styles. */
function inlineStyleFor(node: StructuredContentElement): TextStyle | null {
  const s = node.style ?? {};
  const style: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
  if (s.fontStyle === 'italic') style.fontStyle = 'italic';
  if (s.fontWeight === 'bold' || s.fontWeight === 700) style.fontWeight = 'bold';
  const size = fontSize(s.fontSize);
  if (size) style.fontSize = size;
  if (typeof s.color === 'string') style.color = s.color;
  if (s.textDecorationLine === 'underline' || s.textDecorationLine === 'line-through') {
    style.textDecorationLine = s.textDecorationLine;
  }
  if (isBadge(node)) Object.assign(style, styles.badge);
  return Object.keys(style).length > 0 ? style : null;
}

function blockStyleFor(node: StructuredContentElement) {
  const content = node.data?.content;
  if (content === 'example-sentence' || content === 'example-sentence-a' || content === 'example-sentence-b') {
    return styles.example;
  }
  if (content === 'sense' || content === 'glossary') return styles.section;
  if (typeof node.style?.marginLeft === 'number') return { marginLeft: node.style.marginLeft * 15 };
  return null;
}

const styles = StyleSheet.create({
  block: { gap: 4 },
  section: { marginBottom: 4 },
  list: { gap: 2 },
  listItem: { flexDirection: 'row', gap: 6 },
  marker: { color: colors.muted, minWidth: 16 },
  listItemBody: { flex: 1 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, marginVertical: 4 },
  row: { flexDirection: 'row' },
  cell: { flex: 1, padding: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  headerCell: { backgroundColor: colors.surface },
  ruby: { fontSize: 11, color: colors.muted },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  badge: { fontSize: 12, color: colors.muted, backgroundColor: colors.surface },
  example: {
    borderLeftWidth: 3,
    borderLeftColor: colors.border,
    paddingLeft: 8,
    marginVertical: 4,
  },
});
