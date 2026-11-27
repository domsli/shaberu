import { describe, expect, it } from 'vitest';
import { parseAnkiInfo } from '../index';

// NOTE: AnkiMobile's documentation does not show the infoForAdding JSON, and
// the hands-on test (#3) has not recorded it yet. These cases cover the
// plausible shapes; replace them with the observed payload once #3 is done.

describe('parsing AnkiMobile infoForAdding data', () => {
  it('reads profiles with their decks and note types (objects with names)', () => {
    const json = JSON.stringify({
      profiles: [
        {
          name: 'User 1',
          decks: [{ name: 'Default', id: 1 }, { name: 'Japanese::Mining', id: 2 }],
          notetypes: [
            { name: 'Basic', fields: [{ name: 'Front' }, { name: 'Back' }] },
            { name: 'Mining', fields: [{ name: 'Word' }, { name: 'Meaning' }] },
          ],
        },
      ],
    });

    expect(parseAnkiInfo(json)).toEqual({
      profiles: [
        {
          name: 'User 1',
          decks: ['Default', 'Japanese::Mining'],
          noteTypes: [
            { name: 'Basic', fields: ['Front', 'Back'] },
            { name: 'Mining', fields: ['Word', 'Meaning'] },
          ],
        },
      ],
    });
  });

  it('accepts plain name lists and alternative key spellings', () => {
    const json = JSON.stringify([{ profile: 'Me', decks: ['Default'], noteTypes: [{ name: 'Basic', fields: ['Front', 'Back'] }] }]);
    expect(parseAnkiInfo(json)).toEqual({
      profiles: [{ name: 'Me', decks: ['Default'], noteTypes: [{ name: 'Basic', fields: ['Front', 'Back'] }] }],
    });
  });

  it.each([
    ['missing', null],
    ['not JSON', '{nope'],
    ['no profiles', '{"something": 1}'],
    ['empty profiles', '{"profiles": []}'],
  ])('returns null when the data is %s', (_name, input) => {
    expect(parseAnkiInfo(input)).toBeNull();
  });
});
