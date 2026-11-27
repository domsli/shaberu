/** A Yomitan structured-content node, stored as-is. */
export type StructuredContent = string | StructuredContent[] | StructuredContentElement;

export interface StructuredContentElement {
  tag: string;
  content?: StructuredContent;
  data?: Record<string, string>;
  style?: Record<string, string | number>;
  lang?: string;
  href?: string;
  path?: string;
  title?: string;
  alt?: string;
  [key: string]: unknown;
}

/** One definition of an Entry. */
export type Definition =
  | { type: 'text'; text: string }
  | { type: 'structured-content'; content: StructuredContent }
  | ({ type: 'image'; path: string } & Record<string, unknown>);

export interface Tag {
  name: string;
  category: string;
  notes: string;
  order: number;
}

export interface DictionaryInfo {
  id: string;
  title: string;
  revision: string;
  /** Position in the user's priority order; 0 is the highest priority. */
  priority: number;
  /** Set when this Dictionary is the Bundled Dictionary. */
  bundledVersion: string | null;
}

/** One Entry from one Dictionary, within a grouped result. */
export interface EntryDefinitions {
  definitions: Definition[];
  definitionTags: Tag[];
  termTags: Tag[];
  rules: string[];
}

export interface DictionaryDefinitions {
  dictionaryId: string;
  dictionaryTitle: string;
  entries: EntryDefinitions[];
}

export interface Frequency {
  dictionaryTitle: string;
  value: number;
  displayValue: string;
}

/** A pitch accent: the mora after which the pitch drops (0 = no drop), or a pattern string. */
export interface PitchPosition {
  position: number | string;
  tags: string[];
}

export interface PitchAccent {
  dictionaryTitle: string;
  reading: string;
  positions: PitchPosition[];
}

/** All Entries sharing an Expression + Reading, across Dictionaries. */
export interface ResultGroup {
  expression: string;
  reading: string;
  /** Definitions stacked in the user's Dictionary priority order. */
  dictionaries: DictionaryDefinitions[];
  /** Frequency data, in Dictionary priority order. */
  frequencies: Frequency[];
  /** Pitch accent data, in Dictionary priority order. */
  pitches: PitchAccent[];
  /** Whether at least one Sent Note exists for this Expression + Reading. */
  mined: boolean;
}

export type QueryKind = 'japanese' | 'english';

export interface SearchResult {
  kind: QueryKind;
  groups: ResultGroup[];
}

export interface ImportProgress {
  /** 0..1 */
  fraction: number;
  stage: string;
}

export interface ImportOptions {
  onProgress?: (progress: ImportProgress) => void;
}

/** An Entry the user opened. */
export interface HistoryItem {
  expression: string;
  reading: string;
  /** Milliseconds since the epoch. */
  openedAt: number;
}
