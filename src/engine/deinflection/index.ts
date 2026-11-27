import { japaneseTransforms } from './japanese-transforms';
import { LanguageTransformer } from './language-transformer';

let transformer: LanguageTransformer | null = null;

function getTransformer(): LanguageTransformer {
  if (!transformer) {
    transformer = new LanguageTransformer();
    transformer.addDescriptor(japaneseTransforms);
  }
  return transformer;
}

/** A candidate dictionary form of a conjugated Query. */
export interface Deinflection {
  text: string;
  /** Condition flags the matching Entry's part of speech must share (0 matches anything). */
  conditions: number;
}

/**
 * Derives the candidate dictionary forms of a (possibly conjugated) Query,
 * e.g. 食べなかった → 食べる. The Query itself is not included.
 */
export function deinflect(query: string): Deinflection[] {
  return getTransformer()
    .transform(query)
    .filter((t) => t.trace.length > 0)
    .map(({ text, conditions }) => ({ text, conditions }));
}

/** Whether an Entry with these part-of-speech rules can be the dictionary form of a Deinflection. */
export function rulesMatch(deinflection: Deinflection, entryRules: string[]): boolean {
  const entryConditions = getTransformer().getConditionFlagsFromPartsOfSpeech(entryRules);
  return LanguageTransformer.conditionsMatch(deinflection.conditions, entryConditions);
}
