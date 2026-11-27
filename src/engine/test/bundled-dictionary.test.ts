import { describe, expect, it } from 'vitest';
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

  it('rejects a file that is not a Dictionary database', async () => {
    const ctx = createTestEngine();
    const db = ctx.driver.open('junk.db');
    db.exec('CREATE TABLE something (x)');
    db.close();

    expect(() => ctx.engine.installDictionaryFile('junk.db', { bundledVersion: '1' })).toThrow(InvalidDictionaryError);
    expect(ctx.engine.listDictionaries()).toEqual([]);
  });
});
