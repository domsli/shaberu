import { describe, expect, it } from 'vitest';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const words = buildDictionaryZip({
  title: 'Words',
  terms: [
    term('猫', 'ねこ', ['cat']),
    term('子猫', 'こねこ', ['kitten']),
    term('バナナ', 'ばなな', ['banana']),
    term('食べる', 'たべる', ['to eat'], { rules: 'v1' }),
    term('食べ物', 'たべもの', ['food']),
    term('食べ放題', 'たべほうだい', ['all-you-can-eat']),
    term('たべ', '', ['(fictional exact match)']),
    term('招き猫', 'まねきねこ', ['beckoning cat']),
  ],
});

async function engineWith(...zips: Uint8Array[]) {
  const { engine } = createTestEngine();
  for (const zip of zips) await engine.importDictionary(zip);
  return engine;
}

describe('Japanese search', () => {
  it('treats katakana and hiragana as the same', async () => {
    const engine = await engineWith(words);
    expect(keys(engine.search('ネコ').groups)[0]).toBe('猫【ねこ】');
    expect(keys(engine.search('ばなな').groups)[0]).toBe('バナナ【ばなな】');
  });

  it('returns starts-with matches after exact matches', async () => {
    const engine = await engineWith(words);
    const result = keys(engine.search('たべ').groups);
    expect(result[0]).toBe('たべ【たべ】');
    expect(result.slice(1).sort()).toEqual(['食べる【たべる】', '食べ放題【たべほうだい】', '食べ物【たべもの】'].sort());
  });

  it('returns middle-of-word matches after exact and starts-with matches', async () => {
    const engine = await engineWith(
      words,
      buildDictionaryZip({ title: 'More', terms: [term('猫舌', 'ねこじた', ['sensitive to heat'])] }),
    );
    const result = keys(engine.search('猫').groups);
    expect(result[0]).toBe('猫【ねこ】');
    expect(result[1]).toBe('猫舌【ねこじた】');
    expect(result.slice(2).sort()).toEqual(['子猫【こねこ】', '招き猫【まねきねこ】']);
  });

  it('ranks more frequent Entries first within a tier, using frequency from any Dictionary', async () => {
    const frequencies = buildDictionaryZip({
      title: 'Frequencies',
      termMeta: [
        ['食べ放題', 'freq', 9000],
        ['食べ物', 'freq', { reading: 'たべもの', frequency: 300 }],
        ['食べる', 'freq', { reading: 'たべる', frequency: { value: 50, displayValue: '50' } }],
      ],
    });
    const engine = await engineWith(words, frequencies);

    expect(keys(engine.search('たべ').groups)).toEqual([
      'たべ【たべ】',
      '食べる【たべる】',
      '食べ物【たべもの】',
      '食べ放題【たべほうだい】',
    ]);
  });

  it('treats higher values as more frequent when the Dictionary uses occurrence counts', async () => {
    const occurrences = buildDictionaryZip({
      title: 'Occurrences',
      index: { frequencyMode: 'occurrence-based' },
      termMeta: [
        ['招き猫', 'freq', 10],
        ['子猫', 'freq', 500],
      ],
    });
    const engine = await engineWith(words, occurrences);

    expect(keys(engine.search('猫').groups)).toEqual(['猫【ねこ】', '子猫【こねこ】', '招き猫【まねきねこ】']);
  });

  it('exposes frequency values on results', async () => {
    const engine = await engineWith(
      words,
      buildDictionaryZip({ title: 'Freq', termMeta: [['猫', 'freq', { value: 1200, displayValue: '1200㋕' }]] }),
    );
    expect(engine.search('猫').groups[0].frequencies).toEqual([
      { dictionaryTitle: 'Freq', value: 1200, displayValue: '1200㋕' },
    ]);
  });
});
