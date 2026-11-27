/*
 * Copyright (C) 2024-2026  Yomitan Authors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Ported to TypeScript for Shaberu from Yomitan (https://github.com/yomidevs/yomitan),
 * upstream commit e7334a96106a6c74e6fa75bd33a5ea1219d92712, file ext/js/language/language-transformer.js,
 * with the descriptor types from types/ext/language-transformer.d.ts.
 * Changes: TypeScript types; the cycle warning is dropped instead of logged;
 * getUserFacingInflectionRules is omitted.
 */

export interface Condition {
  name: string;
  isDictionaryForm: boolean;
  i18n?: { language: string; name: string; description?: string }[];
  subConditions?: string[];
}

export interface Rule<TCondition extends string = string> {
  type: 'suffix' | 'prefix' | 'wholeWord' | 'other';
  isInflected: RegExp;
  deinflect: (inflectedWord: string) => string;
  conditionsIn: TCondition[];
  conditionsOut: TCondition[];
}

export interface SuffixRule<TCondition extends string = string> extends Rule<TCondition> {
  type: 'suffix';
  deinflected: string;
}

export interface Transform<TCondition extends string = string> {
  name: string;
  description?: string;
  i18n?: { language: string; name: string; description?: string }[];
  rules: Rule<TCondition>[];
}

export interface LanguageTransformDescriptor<TCondition extends string = string> {
  language: string;
  conditions: Record<TCondition, Condition>;
  transforms: Record<string, Transform<TCondition>>;
}

interface InternalRule {
  type: Rule['type'];
  isInflected: RegExp;
  deinflect: (inflectedWord: string) => string;
  conditionsIn: number;
  conditionsOut: number;
}

interface InternalTransform {
  id: string;
  name: string;
  description?: string;
  rules: InternalRule[];
  heuristic: RegExp;
}

export interface TraceFrame {
  transform: string;
  ruleIndex: number;
  text: string;
}

export interface TransformedText {
  text: string;
  conditions: number;
  trace: TraceFrame[];
}

export class LanguageTransformer {
  private nextFlagIndex = 0;
  private transforms: InternalTransform[] = [];
  private conditionTypeToConditionFlagsMap = new Map<string, number>();
  private partOfSpeechToConditionFlagsMap = new Map<string, number>();

  clear(): void {
    this.nextFlagIndex = 0;
    this.transforms = [];
    this.conditionTypeToConditionFlagsMap.clear();
    this.partOfSpeechToConditionFlagsMap.clear();
  }

  addDescriptor<TCondition extends string>(descriptor: LanguageTransformDescriptor<TCondition>): void {
    const { conditions, transforms } = descriptor;
    const conditionEntries = Object.entries(conditions) as [string, Condition][];
    const { conditionFlagsMap, nextFlagIndex } = this.getConditionFlagsMap(conditionEntries, this.nextFlagIndex);

    const transforms2: InternalTransform[] = [];

    for (const [transformId, transform] of Object.entries(transforms) as [string, Transform<TCondition>][]) {
      const { name, description, rules } = transform;
      const rules2: InternalRule[] = [];
      for (let j = 0, jj = rules.length; j < jj; ++j) {
        const { type, isInflected, deinflect, conditionsIn, conditionsOut } = rules[j];
        const conditionFlagsIn = this.getConditionFlagsStrict(conditionFlagsMap, conditionsIn);
        if (conditionFlagsIn === null) {
          throw new Error(`Invalid conditionsIn for transform ${transformId}.rules[${j}]`);
        }
        const conditionFlagsOut = this.getConditionFlagsStrict(conditionFlagsMap, conditionsOut);
        if (conditionFlagsOut === null) {
          throw new Error(`Invalid conditionsOut for transform ${transformId}.rules[${j}]`);
        }
        rules2.push({
          type,
          isInflected,
          deinflect,
          conditionsIn: conditionFlagsIn,
          conditionsOut: conditionFlagsOut,
        });
      }
      const isInflectedTests = rules.map((rule) => rule.isInflected);
      const heuristic = new RegExp(isInflectedTests.map((regExp) => regExp.source).join('|'));
      transforms2.push({ id: transformId, name, description, rules: rules2, heuristic });
    }

    this.nextFlagIndex = nextFlagIndex;
    for (const transform of transforms2) {
      this.transforms.push(transform);
    }

    for (const [type, { isDictionaryForm }] of conditionEntries) {
      const flags = conditionFlagsMap.get(type);
      if (typeof flags === 'undefined') continue; // This case should never happen
      this.conditionTypeToConditionFlagsMap.set(type, flags);
      if (isDictionaryForm) {
        this.partOfSpeechToConditionFlagsMap.set(type, flags);
      }
    }
  }

  getConditionFlagsFromPartsOfSpeech(partsOfSpeech: string[]): number {
    return this.getConditionFlags(this.partOfSpeechToConditionFlagsMap, partsOfSpeech);
  }

  getConditionFlagsFromConditionTypes(conditionTypes: string[]): number {
    return this.getConditionFlags(this.conditionTypeToConditionFlagsMap, conditionTypes);
  }

  getConditionFlagsFromConditionType(conditionType: string): number {
    return this.getConditionFlags(this.conditionTypeToConditionFlagsMap, [conditionType]);
  }

  transform(sourceText: string): TransformedText[] {
    const results = [LanguageTransformer.createTransformedText(sourceText, 0, [])];
    for (let i = 0; i < results.length; ++i) {
      const { text, conditions, trace } = results[i];
      for (const transform of this.transforms) {
        if (!transform.heuristic.test(text)) continue;

        const { id, rules } = transform;
        for (let j = 0, jj = rules.length; j < jj; ++j) {
          const rule = rules[j];
          if (!LanguageTransformer.conditionsMatch(conditions, rule.conditionsIn)) continue;
          const { isInflected, deinflect } = rule;
          if (!isInflected.test(text)) continue;

          const isCycle = trace.some(
            (frame) => frame.transform === id && frame.ruleIndex === j && frame.text === text,
          );
          if (isCycle) continue;

          results.push(
            LanguageTransformer.createTransformedText(
              deinflect(text),
              rule.conditionsOut,
              this.extendTrace(trace, { transform: id, ruleIndex: j, text }),
            ),
          );
        }
      }
    }
    return results;
  }

  static createTransformedText(text: string, conditions: number, trace: TraceFrame[]): TransformedText {
    return { text, conditions, trace };
  }

  /**
   * If `currentConditions` is `0`, then `nextConditions` is ignored and `true` is returned.
   * Otherwise, there must be at least one shared condition between `currentConditions` and `nextConditions`.
   */
  static conditionsMatch(currentConditions: number, nextConditions: number): boolean {
    return currentConditions === 0 || (currentConditions & nextConditions) !== 0;
  }

  private getConditionFlagsMap(
    conditions: [string, Condition][],
    nextFlagIndex: number,
  ): { conditionFlagsMap: Map<string, number>; nextFlagIndex: number } {
    const conditionFlagsMap = new Map<string, number>();
    let targets = conditions;
    while (targets.length > 0) {
      const nextTargets: [string, Condition][] = [];
      for (const target of targets) {
        const [type, condition] = target;
        const { subConditions } = condition;
        let flags = 0;
        if (typeof subConditions === 'undefined') {
          if (nextFlagIndex >= 32) {
            // Flags greater than or equal to 32 don't work because JavaScript only supports up to 32-bit integer operations
            throw new Error('Maximum number of conditions was exceeded');
          }
          flags = 1 << nextFlagIndex;
          ++nextFlagIndex;
        } else {
          const multiFlags = this.getConditionFlagsStrict(conditionFlagsMap, subConditions);
          if (multiFlags === null) {
            nextTargets.push(target);
            continue;
          } else {
            flags = multiFlags;
          }
        }
        conditionFlagsMap.set(type, flags);
      }
      if (nextTargets.length === targets.length) {
        // Cycle in subRule declaration
        throw new Error('Maximum number of conditions was exceeded');
      }
      targets = nextTargets;
    }
    return { conditionFlagsMap, nextFlagIndex };
  }

  private getConditionFlagsStrict(conditionFlagsMap: Map<string, number>, conditionTypes: string[]): number | null {
    let flags = 0;
    for (const conditionType of conditionTypes) {
      const flags2 = conditionFlagsMap.get(conditionType);
      if (typeof flags2 === 'undefined') {
        return null;
      }
      flags |= flags2;
    }
    return flags;
  }

  private getConditionFlags(conditionFlagsMap: Map<string, number>, conditionTypes: string[]): number {
    let flags = 0;
    for (const conditionType of conditionTypes) {
      let flags2 = conditionFlagsMap.get(conditionType);
      if (typeof flags2 === 'undefined') {
        flags2 = 0;
      }
      flags |= flags2;
    }
    return flags;
  }

  private extendTrace(trace: TraceFrame[], newFrame: TraceFrame): TraceFrame[] {
    const newTrace = [newFrame];
    for (const { transform, ruleIndex, text } of trace) {
      newTrace.push({ transform, ruleIndex, text });
    }
    return newTrace;
  }
}
