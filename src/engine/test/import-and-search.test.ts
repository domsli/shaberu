import { describe, expect, it } from 'vitest';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const basic = buildDictionaryZip({
  title: 'Basic',
  revision: '2024-01-01',
  terms: [
    term('猫', 'ねこ', ['cat']),
    term('犬', 'いぬ', ['dog']),
    term('ねこ', '', ['cat (kana)']),
  ],
});

describe('importing a Dictionary and searching it exactly', () => {
  it('finds an Entry whose Expression exactly matches a kanji Query', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(basic);

    const result = engine.search('猫');

    expect(keys(result.groups)).toEqual(['猫【ねこ】']);
    expect(result.groups[0].dictionaries[0].entries[0].definitions).toEqual([{ type: 'text', text: 'cat' }]);
  });

  it('finds Entries whose Reading exactly matches a kana Query', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(basic);

    expect(keys(engine.search('ねこ').groups).sort()).toEqual(['ねこ【ねこ】', '猫【ねこ】']);
  });

  it('returns nothing before any Dictionary is installed', () => {
    const { engine } = createTestEngine();
    expect(engine.search('猫').groups).toEqual([]);
  });

  it('lists the imported Dictionary with its title and revision, and survives a restart', async () => {
    const ctx = createTestEngine();
    await ctx.engine.importDictionary(basic);

    const engine = ctx.reopen();

    expect(engine.listDictionaries().map((d) => [d.title, d.revision])).toEqual([['Basic', '2024-01-01']]);
    expect(keys(engine.search('犬').groups)).toEqual(['犬【いぬ】']);
  });
});
