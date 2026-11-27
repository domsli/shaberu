import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { InvalidDictionaryError } from '../index';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const first = buildDictionaryZip({ title: 'First', terms: [term('猫', 'ねこ', ['cat (first)']), term('犬', 'いぬ', ['dog'])] });
const second = buildDictionaryZip({ title: 'Second', terms: [term('猫', 'ねこ', ['cat (second)'])] });

const titlesOf = (group: { dictionaries: { dictionaryTitle: string }[] }) => group.dictionaries.map((d) => d.dictionaryTitle);

describe('several Dictionaries', () => {
  it('groups Entries sharing an Expression + Reading into one result, stacked in priority order', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(first);
    await engine.importDictionary(second);

    const groups = engine.search('猫').groups;
    expect(keys(groups)).toEqual(['猫【ねこ】']);
    expect(titlesOf(groups[0])).toEqual(['First', 'Second']);
  });

  it('reflects a new priority order in grouped results, and keeps it after a restart', async () => {
    const ctx = createTestEngine();
    await ctx.engine.importDictionary(first);
    await ctx.engine.importDictionary(second);
    const [a, b] = ctx.engine.listDictionaries();

    ctx.engine.setDictionaryOrder([b.id, a.id]);
    const engine = ctx.reopen();

    expect(engine.listDictionaries().map((d) => d.title)).toEqual(['Second', 'First']);
    expect(titlesOf(engine.search('猫').groups[0])).toEqual(['Second', 'First']);
  });

  it('deletes a Dictionary and its Entries', async () => {
    const ctx = createTestEngine();
    await ctx.engine.importDictionary(first);
    await ctx.engine.importDictionary(second);

    ctx.engine.deleteDictionary(ctx.engine.listDictionaries()[0].id);

    expect(ctx.engine.listDictionaries().map((d) => d.title)).toEqual(['Second']);
    expect(ctx.engine.search('犬').groups).toEqual([]);
    expect(titlesOf(ctx.engine.search('猫').groups[0])).toEqual(['Second']);
    expect(ctx.reopen().search('犬').groups).toEqual([]);
  });

  it('reports import progress up to completion', async () => {
    const { engine } = createTestEngine();
    const fractions: number[] = [];
    await engine.importDictionary(first, { onProgress: (p) => fractions.push(p.fraction) });

    expect(fractions[0]).toBe(0);
    expect(fractions[fractions.length - 1]).toBe(1);
    expect([...fractions].sort((x, y) => x - y)).toEqual(fractions);
  });

  it('imports a Dictionary with kanji banks, ignoring the kanji data', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(
      buildDictionaryZip({
        title: 'With kanji',
        terms: [term('猫', 'ねこ', ['cat'])],
        kanji: [['猫', 'ビョウ', 'ねこ', '', ['cat'], {}]],
        kanjiMeta: [['猫', 'freq', 1]],
      }),
    );
    expect(keys(engine.search('猫').groups)).toEqual(['猫【ねこ】']);
  });
});

describe('invalid imports', () => {
  const cases: [string, Uint8Array][] = [
    ['not a zip', strToU8('this is not a zip file')],
    ['no index.json', zipSync({ 'term_bank_1.json': strToU8('[]') })],
    ['index.json without a title', zipSync({ 'index.json': strToU8('{"format":3,"revision":"1"}') })],
    ['an unsupported format', zipSync({ 'index.json': strToU8('{"title":"X","format":99}') })],
    [
      'a malformed term bank',
      zipSync({ 'index.json': strToU8('{"title":"X","format":3}'), 'term_bank_1.json': strToU8('[["猫", "ねこ"') }),
    ],
  ];

  it.each(cases)('rejects %s with a clear error and leaves no partial Dictionary', async (_name, zip) => {
    const ctx = createTestEngine();
    await ctx.engine.importDictionary(first);

    const attempt = ctx.engine.importDictionary(zip);
    await expect(attempt).rejects.toBeInstanceOf(InvalidDictionaryError);
    await expect(attempt).rejects.toThrow(/\w/);

    expect(ctx.engine.listDictionaries().map((d) => d.title)).toEqual(['First']);
    expect(ctx.reopen().listDictionaries().map((d) => d.title)).toEqual(['First']);
  });

  it('leaves no Entries behind when a later term bank is malformed', async () => {
    const { engine } = createTestEngine();
    const zip = zipSync({
      'index.json': strToU8('{"title":"Half","format":3}'),
      'term_bank_1.json': strToU8(JSON.stringify([term('鳥', 'とり', ['bird'])])),
      'term_bank_2.json': strToU8('not json'),
    });
    await expect(engine.importDictionary(zip)).rejects.toBeInstanceOf(InvalidDictionaryError);
    expect(engine.search('鳥').groups).toEqual([]);
  });
});
