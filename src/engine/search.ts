import { deinflect, rulesMatch } from './deinflection';
import { splitSpaces, type DictionaryReader, type TermMatch } from './dictionary-db';
import { ftsPhrase, normaliseMeaning } from './definition-text';
import { toHiragana } from './kana';
import type { Frequency } from './types';

/** Japanese ranking tiers, best first. */
export const enum Tier {
  Exact = 1,
  Deinflected = 2,
  StartsWith = 3,
  Middle = 4,
}

export interface InstalledDictionary {
  id: string;
  title: string;
  reader: DictionaryReader;
}

export interface Candidate {
  expression: string;
  reading: string;
  tier: number;
  score: number;
  /** Earliest position of a whole-meaning match within the Entry (0 when not applicable). */
  position: number;
  /** Lower sorts first. Null when no Dictionary has frequency data for it. */
  frequencyRank: number | null;
  frequencies: Frequency[];
}

export const keyOf = (expression: string, reading: string) => `${expression}\u0000${reading}`;

/** Collects candidates, keeping the best tier and highest score per Expression + Reading. */
export class CandidateSet {
  private map = new Map<string, Candidate>();

  add(m: TermMatch, tier: number): void {
    const key = keyOf(m.expression, m.reading);
    const existing = this.map.get(key);
    if (!existing) {
      this.map.set(key, {
        expression: m.expression,
        reading: m.reading,
        tier,
        score: m.score,
        position: m.position ?? 0,
        frequencyRank: null,
        frequencies: [],
      });
    } else {
      if (tier < existing.tier) existing.position = m.position ?? 0;
      else if (tier === existing.tier) existing.position = Math.min(existing.position, m.position ?? 0);
      existing.tier = Math.min(existing.tier, tier);
      existing.score = Math.max(existing.score, m.score);
    }
  }

  get size(): number {
    return this.map.size;
  }

  values(): Candidate[] {
    return [...this.map.values()];
  }
}

/**
 * Attaches frequency data from every Dictionary (in priority order) to the
 * candidates. The frequency used for ranking is the one from the
 * highest-priority Dictionary that has data for the Expression + Reading.
 */
export function attachFrequencies(candidates: Candidate[], dictionaries: InstalledDictionary[]): void {
  if (candidates.length === 0) return;
  const byExpression = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const list = byExpression.get(c.expression) ?? [];
    list.push(c);
    byExpression.set(c.expression, list);
  }
  const expressions = [...byExpression.keys()];
  for (const d of dictionaries) {
    const records = d.reader.findFrequencies(expressions);
    if (records.length === 0) continue;
    const rankBased = d.reader.meta.rankBasedFrequency;
    for (const r of records) {
      for (const c of byExpression.get(r.expression) ?? []) {
        if (r.reading !== null && toHiragana(r.reading) !== toHiragana(c.reading)) continue;
        // One value per Dictionary per candidate: the first (most specific) wins.
        if (c.frequencies.some((f) => f.dictionaryTitle === d.title)) continue;
        c.frequencies.push({ dictionaryTitle: d.title, value: r.value, displayValue: r.display });
        if (c.frequencyRank === null) c.frequencyRank = rankBased ? r.value : -r.value;
      }
    }
  }
}

/**
 * Tier first; then more frequent; then an earlier whole meaning; then the
 * Dictionary's own popularity score; then shorter.
 */
export function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.frequencyRank !== b.frequencyRank) {
    if (a.frequencyRank === null) return 1;
    if (b.frequencyRank === null) return -1;
    return a.frequencyRank - b.frequencyRank;
  }
  if (a.position !== b.position) return a.position - b.position;
  if (a.score !== b.score) return b.score - a.score;
  if (a.expression.length !== b.expression.length) return a.expression.length - b.expression.length;
  return a.expression < b.expression ? -1 : a.expression > b.expression ? 1 : 0;
}

/** Reverse Search ranking tiers, best first. */
export const enum EnglishTier {
  WholeMeaning = 1,
  Mentions = 2,
}

/** Collects Reverse Search candidates for an English Query across all Dictionaries. */
export function collectEnglishCandidates(query: string, dictionaries: InstalledDictionary[]): CandidateSet {
  const set = new CandidateSet();
  const phrase = ftsPhrase(query);
  if (!phrase) return set;
  const meaning = normaliseMeaning(query);
  for (const d of dictionaries) {
    if (meaning.length > 0) for (const m of d.reader.findByMeaning(meaning)) set.add(m, EnglishTier.WholeMeaning);
    for (const m of d.reader.findByDefinitionText(phrase)) set.add(m, EnglishTier.Mentions);
  }
  return set;
}

/**
 * Collects Japanese search candidates for a Query across all Dictionaries.
 * Middle-of-word matching (a full scan) is skipped once the better tiers
 * already hold `limit` results, since middle-of-word matches rank after them.
 */
export function collectJapaneseCandidates(
  query: string,
  dictionaries: InstalledDictionary[],
  limit: number,
): CandidateSet {
  const q = toHiragana(query);
  const set = new CandidateSet();
  // Deinflect the hiragana form; transforms are written in hiragana, and
  // kanji in the Query pass through unchanged.
  const deinflections = new Map<string, ReturnType<typeof deinflect>>();
  for (const d of deinflect(q)) {
    if (d.text.length === 0 || d.text === q) continue;
    const list = deinflections.get(d.text) ?? [];
    list.push(d);
    deinflections.set(d.text, list);
  }
  for (const d of dictionaries) {
    for (const m of d.reader.findExact([q])) set.add(m, Tier.Exact);
    for (const m of d.reader.findExact([...deinflections.keys()])) {
      const rules = splitSpaces(m.rules);
      const forms = [
        ...(deinflections.get(toHiragana(m.expression)) ?? []),
        ...(deinflections.get(toHiragana(m.reading)) ?? []),
      ];
      if (forms.some((f) => rulesMatch(f, rules))) set.add(m, Tier.Deinflected);
    }
    for (const m of d.reader.findStartingWith(q)) set.add(m, Tier.StartsWith);
  }
  if (set.size < limit) {
    for (const d of dictionaries) {
      for (const m of d.reader.findContaining(q)) set.add(m, Tier.Middle);
    }
  }
  return set;
}
