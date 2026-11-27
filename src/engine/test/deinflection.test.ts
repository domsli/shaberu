import { describe, expect, it } from 'vitest';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const verbs = buildDictionaryZip({
  title: 'Verbs',
  terms: [
    term('食べる', 'たべる', ['to eat'], { rules: 'v1' }),
    term('書く', 'かく', ['to write'], { rules: 'v5' }),
    term('高い', 'たかい', ['high; expensive'], { rules: 'adj-i' }),
    term('食べ物', 'たべもの', ['food']),
    term('食べなかった', 'たべなかった', ['(fictional exact match)']),
    term('食べ過ぎ', 'たべすぎ', ['overeating']),
  ],
});

async function engine() {
  const { engine } = createTestEngine();
  await engine.importDictionary(verbs);
  return engine;
}

describe('Deinflection', () => {
  it.each([
    ['negative', '食べない', '食べる【たべる】'],
    ['past', '食べた', '食べる【たべる】'],
    ['negative past', '食べなかった', '食べる【たべる】'],
    ['te-form', '食べて', '食べる【たべる】'],
    ['potential', '食べられる', '食べる【たべる】'],
    ['passive', '書かれる', '書く【かく】'],
    ['causative', '食べさせる', '食べる【たべる】'],
    ['polite', '書きます', '書く【かく】'],
    ['godan past', '書いた', '書く【かく】'],
    ['i-adjective past', '高かった', '高い【たかい】'],
    ['chained causative-passive negative past', '食べさせられなかった', '食べる【たべる】'],
    ['kana query', 'たべなかった', '食べる【たべる】'],
    ['katakana query', 'タベナカッタ', '食べる【たべる】'],
  ])('finds the dictionary form of a %s (%s)', async (_name, query, expected) => {
    const result = keys((await engine()).search(query).groups);
    expect(result).toContain(expected);
  });

  it('ranks deinflected matches after exact matches and before starts-with matches', async () => {
    const result = keys((await engine()).search('食べ').groups);
    // 食べ is a masu-stem of 食べる; 食べ物 and 食べ過ぎ only start with it.
    expect(result[0]).toBe('食べる【たべる】');
    expect(result.slice(1)).toEqual(expect.arrayContaining(['食べ物【たべもの】', '食べ過ぎ【たべすぎ】']));

    const negativePast = keys((await engine()).search('食べなかった').groups);
    expect(negativePast.slice(0, 2)).toEqual(['食べなかった【たべなかった】', '食べる【たべる】']);
  });

  it('only matches Entries whose part of speech fits the conjugation', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(
      buildDictionaryZip({ terms: [term('かく', 'かく', ['(a noun with no verb rules)'])] }),
    );
    expect(keys(engine.search('かいた').groups)).toEqual([]);
  });
});
