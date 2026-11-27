import { describe, expect, it } from 'vitest';
import { buildAddNoteUrl, definitionsToHtml, parseAnkiCallback, type AnkiConfig } from '../index';
import { buildDictionaryZip, createTestEngine, term } from './fixtures';

const structured = {
  type: 'structured-content',
  content: [
    {
      tag: 'ul',
      data: { content: 'glossary' },
      content: [{ tag: 'li', content: 'cat' }, { tag: 'li', content: 'feline <wild> & "domestic"' }],
    },
    { tag: 'img', path: 'img/cat.png' },
    { tag: 'span', style: { fontWeight: 'bold', fontSize: '0.8em' }, content: [{ tag: 'ruby', content: ['猫', { tag: 'rt', content: 'ねこ' }] }] },
  ],
};

const first = buildDictionaryZip({
  title: 'First',
  terms: [term('猫', 'ねこ', [structured, { type: 'image', path: 'img/photo.png' }])],
  termMeta: [
    ['猫', 'pitch', { reading: 'ねこ', pitches: [{ position: 1 }] }],
    ['猫', 'freq', { value: 1200, displayValue: '1200' }],
  ],
});
const second = buildDictionaryZip({ title: 'Second', terms: [term('猫', 'ねこ', ['a cat; puss'])] });

const config: AnkiConfig = {
  profile: 'User 1',
  deck: 'Japanese::Mining',
  noteType: 'Shaberu & Co',
  fields: [
    { name: 'Word', template: '{expression}' },
    { name: 'Word Reading', template: '{expression}[{reading}]' },
    { name: 'Meaning', template: '{glossary}' },
    { name: 'All', template: '{glossary-all}' },
    { name: 'Pitch', template: '{pitch}' },
    { name: 'Freq', template: '{frequency}' },
    { name: 'Audio', template: '<a href="{youglish-url}">YouGlish</a>' },
  ],
};

async function catGroup() {
  const { engine } = createTestEngine();
  await engine.importDictionary(first);
  await engine.importDictionary(second);
  return engine.getEntry('猫', 'ねこ')!;
}

function params(url: string): URLSearchParams {
  expect(url.startsWith('anki://x-callback-url/addnote?')).toBe(true);
  return new URLSearchParams(url.slice(url.indexOf('?') + 1));
}

describe('Note URL building', () => {
  it('fills every placeholder and names the profile, deck and note type', async () => {
    const url = buildAddNoteUrl(await catGroup(), config);
    const p = params(url);

    expect(p.get('profile')).toBe('User 1');
    expect(p.get('deck')).toBe('Japanese::Mining');
    expect(p.get('type')).toBe('Shaberu & Co');
    expect(p.get('fldWord')).toBe('猫');
    expect(p.get('fldWord Reading')).toBe('猫[ねこ]');
    expect(p.get('fldPitch')).toBe('ねこ [1]');
    expect(p.get('fldFreq')).toBe('1200');
    expect(p.get('fldAudio')).toBe('<a href="https://youglish.com/pronounce/%E7%8C%AB/japanese">YouGlish</a>');
  });

  it('puts the highest-priority Dictionary in {glossary} and every Dictionary in {glossary-all}, as HTML without images', async () => {
    const p = params(buildAddNoteUrl(await catGroup(), config));

    const glossary = p.get('fldMeaning')!;
    expect(glossary).toContain('<li>cat</li>');
    expect(glossary).toContain('feline &lt;wild&gt; &amp; &quot;domestic&quot;');
    expect(glossary).toContain('<ruby>猫<rt>ねこ</rt></ruby>');
    expect(glossary).toContain('font-weight: bold');
    expect(glossary).not.toContain('<img');
    expect(glossary).not.toContain('photo.png');
    expect(glossary).not.toContain('puss');

    const all = p.get('fldAll')!;
    expect(all).toContain('<li>cat</li>');
    expect(all).toContain('a cat; puss');
    expect(all.indexOf('First')).toBeLessThan(all.indexOf('Second'));
    expect(all).not.toContain('<img');
  });

  it('URL-escapes every value', async () => {
    const url = buildAddNoteUrl(await catGroup(), config);
    const query = url.slice(url.indexOf('?') + 1);
    // Only parameter separators remain unescaped.
    expect(query).not.toMatch(/[ <>"#]|&(?![\w%-]+=)/);
    expect(query).toContain('type=Shaberu%20%26%20Co');
  });

  it('asks AnkiMobile to come back to Shaberu with the Expression + Reading on success', async () => {
    const p = params(buildAddNoteUrl(await catGroup(), config));
    const callback = p.get('x-success')!;

    expect(callback.startsWith('shaberu://')).toBe(true);
    expect(parseAnkiCallback(callback)).toEqual({ expression: '猫', reading: 'ねこ' });
    // The router may hand over just the path part.
    expect(parseAnkiCallback(callback.replace('shaberu://', '/'))).toEqual({ expression: '猫', reading: 'ねこ' });
    expect(parseAnkiCallback('shaberu://something-else')).toBeNull();
  });

  it('adds dupes=1 only when the user confirmed a re-add', async () => {
    const group = await catGroup();
    expect(params(buildAddNoteUrl(group, config)).has('dupes')).toBe(false);
    expect(params(buildAddNoteUrl(group, config, { allowDuplicate: true })).get('dupes')).toBe('1');
  });
});

describe('glossary HTML', () => {
  it('escapes plain text definitions and drops image definitions', () => {
    expect(definitionsToHtml([{ type: 'text', text: 'a < b' }, { type: 'image', path: 'x.png' }])).toBe('a &lt; b');
  });

  it('lists several definitions', () => {
    expect(definitionsToHtml([{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }])).toBe(
      '<ol><li>one</li><li>two</li></ol>',
    );
  });
});

describe('Sent Notes and Mined', () => {
  it('marks an Expression + Reading Mined once a Sent Note is recorded, in results and Entry detail', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(first);
    expect(engine.search('猫').groups[0].mined).toBe(false);

    engine.recordSentNote('猫', 'ねこ');

    expect(engine.isMined('猫', 'ねこ')).toBe(true);
    expect(engine.search('猫').groups[0].mined).toBe(true);
    expect(engine.getEntry('猫', 'ねこ')!.mined).toBe(true);
    expect(engine.isMined('猫', 'びょう')).toBe(false);
  });

  it('is Mined regardless of which Dictionary the Note came from', async () => {
    const { engine } = createTestEngine();
    await engine.importDictionary(first);
    engine.recordSentNote('猫', 'ねこ');
    await engine.importDictionary(second);
    engine.deleteDictionary(engine.listDictionaries()[0].id);

    expect(engine.search('猫').groups[0].dictionaries.map((d) => d.dictionaryTitle)).toEqual(['Second']);
    expect(engine.search('猫').groups[0].mined).toBe(true);
  });

  it('survives deleting and re-importing the Dictionary, and a restart', async () => {
    const ctx = createTestEngine();
    await ctx.engine.importDictionary(first);
    ctx.engine.recordSentNote('猫', 'ねこ');
    ctx.engine.deleteDictionary(ctx.engine.listDictionaries()[0].id);
    await ctx.engine.importDictionary(first);

    expect(ctx.reopen().search('猫').groups[0].mined).toBe(true);
  });
});

describe('Anki settings', () => {
  it('saves the profile, deck, note type and field mapping across restarts', () => {
    const ctx = createTestEngine();
    expect(ctx.engine.getAnkiConfig()).toBeNull();

    ctx.engine.saveAnkiConfig(config);

    expect(ctx.reopen().getAnkiConfig()).toEqual(config);
  });
});
