import { describe, expect, it } from 'vitest';
import { isNewerBundledVersion } from '../bundled-manifest';
import { buildDictionaryFile, InvalidDictionaryError } from '../index';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

const jitendex = buildDictionaryZip({
  title: 'Jitendex.org [2026-11-23]',
  revision: '2026.11.23.0',
  terms: [term('猫', 'ねこ', ['cat']), term('食べる', 'たべる', ['to eat'], { rules: 'v1' })],
});

describe('installing a prebuilt Dictionary file', () => {
  it('makes a database built by the same importer searchable as the Bundled Dictionary', async () => {
    const ctx = createTestEngine();
    await buildDictionaryFile(ctx.driver, 'bundled-2026.11.23.0.db', jitendex);

    const info = ctx.engine.installDictionaryFile('bundled-2026.11.23.0.db', { bundledVersion: '2026.11.23.0' });

    expect(info).toMatchObject({ title: 'Jitendex.org [2026-11-23]', bundledVersion: '2026.11.23.0' });
    expect(keys(ctx.engine.search('食べなかった').groups)).toEqual(['食べる【たべる】']);
    expect(ctx.reopen().getBundledDictionary()?.bundledVersion).toBe('2026.11.23.0');
  });

  it('has no Bundled Dictionary until one is installed', () => {
    expect(createTestEngine().engine.getBundledDictionary()).toBeNull();
  });

  it('replaces the old Bundled Dictionary, keeping user Dictionaries, priority order, Mined state and History', async () => {
    const ctx = createTestEngine();
    await buildDictionaryFile(ctx.driver, 'bundled-1.db', jitendex);
    ctx.engine.installDictionaryFile('bundled-1.db', { bundledVersion: '1' });
    await ctx.engine.importDictionary(
      buildDictionaryZip({ title: 'Mine', terms: [term('猫', 'ねこ', ['my cat note'])] }),
    );
    const [bundled, mine] = ctx.engine.listDictionaries();
    ctx.engine.setDictionaryOrder([mine.id, bundled.id]);
    ctx.engine.recordSentNote('猫', 'ねこ');
    ctx.engine.recordHistory('食べる', 'たべる');

    const updated = buildDictionaryZip({
      title: 'Jitendex.org [2026-12-20]',
      revision: '2026.12.20.0',
      terms: [term('猫', 'ねこ', ['cat (updated)']), term('犬', 'いぬ', ['dog'])],
    });
    await buildDictionaryFile(ctx.driver, 'bundled-2.db', updated);
    ctx.engine.installDictionaryFile('bundled-2.db', { bundledVersion: '2' });
    const engine = ctx.reopen();

    expect(engine.listDictionaries().map((d) => [d.title, d.bundledVersion])).toEqual([
      ['Mine', null],
      ['Jitendex.org [2026-12-20]', '2'],
    ]);
    const cat = engine.search('猫').groups[0];
    expect(cat.dictionaries.map((d) => d.entries[0].definitions[0])).toEqual([
      { type: 'text', text: 'my cat note' },
      { type: 'text', text: 'cat (updated)' },
    ]);
    expect(cat.mined).toBe(true);
    expect(engine.listHistory().map((h) => h.expression)).toEqual(['食べる']);
    expect(engine.search('犬').groups).toHaveLength(1);
    expect(ctx.driver.exists('bundled-1.db')).toBe(false);
  });

  it('keeps the old Bundled Dictionary when the new file is invalid', async () => {
    const ctx = createTestEngine();
    await buildDictionaryFile(ctx.driver, 'bundled-1.db', jitendex);
    ctx.engine.installDictionaryFile('bundled-1.db', { bundledVersion: '1' });
    ctx.driver.open('bundled-2.db').close();

    expect(() => ctx.engine.installDictionaryFile('bundled-2.db', { bundledVersion: '2' })).toThrow();
    expect(ctx.engine.getBundledDictionary()?.bundledVersion).toBe('1');
    expect(ctx.engine.search('猫').groups).toHaveLength(1);
  });

  it.each([
    ['2026.12.20.0', '2026.11.23.0', true],
    ['2026.11.23.1', '2026.11.23.0', true],
    ['2026.11.23.0', '2026.11.23.0', false],
    ['2026.10.03.0', '2026.11.23.0', false],
    ['2027.1.2.0', '2026.11.23.0', true],
  ])('treats %s as newer than %s: %s', (latest, installed, newer) => {
    expect(isNewerBundledVersion(latest, installed)).toBe(newer);
  });

  it('rejects a file that is not a Dictionary database', async () => {
    const ctx = createTestEngine();
    const db = ctx.driver.open('junk.db');
    db.exec('CREATE TABLE something (x)');
    db.close();

    expect(() => ctx.engine.installDictionaryFile('junk.db', { bundledVersion: '1' })).toThrow(InvalidDictionaryError);
    expect(ctx.engine.listDictionaries()).toEqual([]);
  });
});
