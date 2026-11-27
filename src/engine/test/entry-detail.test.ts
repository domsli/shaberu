import { describe, expect, it } from 'vitest';
import { buildDictionaryZip, createTestEngine, keys, term } from './fixtures';

/** Shaped like a Jitendex Entry: a glossary list plus an example sentence. */
const jitendexLike = {
  type: 'structured-content',
  content: [
    {
      tag: 'div',
      data: { content: 'sense' },
      content: [
        {
          tag: 'span',
          data: { class: 'tag', code: 'n', content: 'part-of-speech-info' },
          title: 'noun (common)',
          content: 'noun',
        },
        {
          tag: 'ul',
          data: { content: 'glossary' },
          content: [
            { tag: 'li', content: 'cat' },
            { tag: 'li', content: 'feline (esp. domestic)' },
          ],
        },
        {
          tag: 'div',
          data: { content: 'extra-info' },
          content: {
          tag: 'div',
          data: { class: 'extra-box', content: 'example-sentence' },
          content: [
            {
              tag: 'div',
              lang: 'ja',
              content: [{ tag: 'ruby', content: ['猫', { tag: 'rt', content: 'ねこ' }] }, 'が好きです。'],
            },
            { tag: 'div', lang: 'en', content: 'I am fond of whiskers.' },
          ],
          },
        },
        { tag: 'img', path: 'img/cat.svg', width: 2, height: 2, sizeUnits: 'em' },
      ],
    },
  ],
};

const catImage = new Uint8Array([60, 115, 118, 103, 62]); // "<svg>"

const dictionary = buildDictionaryZip({
  title: 'Jitendex-like',
  terms: [
    term('猫', 'ねこ', [jitendexLike, { type: 'image', path: 'img/photo.png' }], { definitionTags: 'n', termTags: 'P' }),
    term('猫目', 'ねこめ', ['cat-like eyes'], { score: -1 }),
  ],
  tags: [
    ['n', 'partOfSpeech', -3, 'noun (common)', 0],
    ['P', 'popular', 10, 'popular term', 10],
  ],
  termMeta: [
    ['猫', 'pitch', { reading: 'ねこ', pitches: [{ position: 1 }] }],
    ['猫目', 'pitch', { reading: 'ねこめ', pitches: [{ position: 0 }, { position: 2, tags: ['alt'] }] }],
  ],
  files: { 'img/cat.svg': catImage, 'img/photo.png': new Uint8Array([1, 2, 3]) },
});

async function engine() {
  const { engine } = createTestEngine();
  await engine.importDictionary(dictionary);
  return engine;
}

describe('Entry detail', () => {
  it('returns all definitions with structured content stored as-is', async () => {
    const entry = (await engine()).getEntry('猫', 'ねこ');
    expect(entry?.dictionaries[0].entries[0].definitions).toEqual([
      jitendexLike,
      { type: 'image', path: 'img/photo.png' },
    ]);
  });

  it('returns null for an Expression + Reading no Dictionary has', async () => {
    expect((await engine()).getEntry('犬', 'いぬ')).toBeNull();
  });

  it('resolves tags to their tag-bank names and notes', async () => {
    const entry = (await engine()).getEntry('猫', 'ねこ')!.dictionaries[0].entries[0];
    expect(entry.definitionTags).toEqual([{ name: 'n', category: 'partOfSpeech', notes: 'noun (common)', order: -3 }]);
    expect(entry.termTags).toEqual([{ name: 'P', category: 'popular', notes: 'popular term', order: 10 }]);
  });

  it('imports pitch accent data', async () => {
    const e = await engine();
    expect(e.getEntry('猫', 'ねこ')!.pitches).toEqual([
      { dictionaryTitle: 'Jitendex-like', reading: 'ねこ', positions: [{ position: 1, tags: [] }] },
    ]);
    expect(e.getEntry('猫目', 'ねこめ')!.pitches[0].positions).toEqual([
      { position: 0, tags: [] },
      { position: 2, tags: ['alt'] },
    ]);
  });

  it('stores Dictionary images and returns their bytes', async () => {
    const e = await engine();
    const dictionaryId = e.listDictionaries()[0].id;
    expect(e.getMedia(dictionaryId, 'img/cat.svg')).toEqual(catImage);
    expect(e.getMedia(dictionaryId, 'img/photo.png')).toEqual(new Uint8Array([1, 2, 3]));
    expect(e.getMedia(dictionaryId, 'img/missing.png')).toBeNull();
  });
});

describe('Reverse Search over structured content', () => {
  it('treats each glossary item as a whole meaning', async () => {
    const e = await engine();
    expect(keys(e.search('cat').groups)[0]).toBe('猫【ねこ】');
    expect(keys(e.search('feline').groups)[0]).toBe('猫【ねこ】');
  });

  it('indexes example sentences too', async () => {
    expect(keys((await engine()).search('whiskers').groups)).toEqual(['猫【ねこ】']);
  });

  it('does not treat tag badges as meanings', async () => {
    expect(keys((await engine()).search('noun').groups)).toEqual([]);
  });
});
