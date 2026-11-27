import { describe, expect, it } from 'vitest';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const dictionary = buildDictionaryZip({
  title: 'English',
  terms: [
    // Popular, but only mentions "cat".
    term('あやとり', 'あやとり', ["cat's cradle (string game)"], { score: 100 }),
    term('猫', 'ねこ', ['cat'], { score: 1 }),
    term('分類', 'ぶんるい', ['category; classification'], { score: 50 }),
    term('連結', 'れんけつ', ['concatenate; link'], { score: 50 }),
    term('飼い猫', 'かいねこ', ['pet cat; house cat'], { score: 5 }),
    term('食べる', 'たべる', ['to eat'], { rules: 'v1' }),
    term('Tシャツ', 'ティーシャツ', ['T-shirt']),
  ],
});

async function engine() {
  const { engine } = createTestEngine();
  await engine.importDictionary(dictionary);
  return engine;
}

describe('Query classification', () => {
  it('runs a Reverse Search for Latin-only Queries', async () => {
    expect((await engine()).search('cat').kind).toBe('english');
  });

  it.each(['猫', 'ねこ', 'ネコ', 'Tシャツ', 'cat猫'])('runs a Japanese search when the Query has kana or kanji (%s)', async (q) => {
    expect((await engine()).search(q).kind).toBe('japanese');
  });

  it('never mixes the two kinds of result', async () => {
    const e = await engine();
    expect(keys(e.search('Tシャツ').groups)).toEqual(['Tシャツ【ティーシャツ】']);
    expect(keys(e.search('cat').groups)).not.toContain('Tシャツ【ティーシャツ】');
  });
});

describe('Reverse Search', () => {
  it('matches whole words only', async () => {
    const result = keys((await engine()).search('cat').groups);
    expect(result).toEqual(expect.arrayContaining(['猫【ねこ】', 'あやとり【あやとり】', '飼い猫【かいねこ】']));
    expect(result).not.toContain('分類【ぶんるい】');
    expect(result).not.toContain('連結【れんけつ】');
  });

  it('ranks Entries whose definition is exactly the Query above ones that merely mention it', async () => {
    const result = keys((await engine()).search('cat').groups);
    expect(result[0]).toBe('猫【ねこ】');
  });

  it('is case-insensitive', async () => {
    expect(keys((await engine()).search('CAT').groups)[0]).toBe('猫【ねこ】');
  });

  it('matches multi-word Queries as a phrase and ignores a leading "to" when comparing whole meanings', async () => {
    const e = await engine();
    expect(keys(e.search('to eat').groups)[0]).toBe('食べる【たべる】');
    expect(keys(e.search('eat').groups)[0]).toBe('食べる【たべる】');
  });

  it('breaks ties within a tier by frequency', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(dictionary);
    await engine.importDictionary(
      buildDictionaryZip({
        title: 'Freq',
        termMeta: [
          ['飼い猫', 'freq', 10],
          ['あやとり', 'freq', 20000],
        ],
      }),
    );
    expect(keys(engine.search('cat').groups)).toEqual(['猫【ねこ】', '飼い猫【かいねこ】', 'あやとり【あやとり】']);
  });

  it('among whole-meaning matches without frequency data, prefers Entries where it is an earlier meaning', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(
      buildDictionaryZip({
        terms: [
          term('遣る', 'やる', ['to send', 'to give', 'to do', 'to eat'], { score: 200 }),
          term('食べる', 'たべる', ['to eat', 'to live on'], { score: 200 }),
        ],
      }),
    );
    expect(keys(engine.search('eat').groups)).toEqual(['食べる【たべる】', '遣る【やる】']);
  });

  it('returns nothing for a Query with no words', async () => {
    expect((await engine()).search('!!').groups).toEqual([]);
  });
});
