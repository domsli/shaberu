import { describe, expect, it } from 'vitest';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const dictionary = buildDictionaryZip({
  terms: [term('猫', 'ねこ', ['cat']), term('犬', 'いぬ', ['dog']), term('鳥', 'とり', ['bird'])],
});

describe('History', () => {
  it('lists opened Entries newest first', () => {
    const { engine } = createTestEngine();
    engine.recordHistory('猫', 'ねこ');
    engine.recordHistory('犬', 'いぬ');
    engine.recordHistory('鳥', 'とり');

    expect(keys(engine.listHistory())).toEqual(['鳥【とり】', '犬【いぬ】', '猫【ねこ】']);
  });

  it('moves a reopened Entry to the top instead of duplicating it', () => {
    const { engine } = createTestEngine();
    engine.recordHistory('猫', 'ねこ');
    engine.recordHistory('犬', 'いぬ');
    engine.recordHistory('猫', 'ねこ');

    expect(keys(engine.listHistory())).toEqual(['猫【ねこ】', '犬【いぬ】']);
  });

  it('clears History', () => {
    const ctx = createTestEngine();
    ctx.engine.recordHistory('猫', 'ねこ');
    ctx.engine.clearHistory();

    expect(ctx.engine.listHistory()).toEqual([]);
    expect(ctx.reopen().listHistory()).toEqual([]);
  });

  it('survives deleting and re-importing the Dictionary, and a restart', async () => {
    const ctx = createTestEngine();
    await ctx.engine.importDictionary(dictionary);
    ctx.engine.recordHistory('犬', 'いぬ');
    ctx.engine.recordHistory('猫', 'ねこ');

    ctx.engine.deleteDictionary(ctx.engine.listDictionaries()[0].id);
    await ctx.engine.importDictionary(dictionary);
    const engine = ctx.reopen();

    expect(keys(engine.listHistory())).toEqual(['猫【ねこ】', '犬【いぬ】']);
    expect(engine.getEntry('猫', 'ねこ')).not.toBeNull();
  });
});
