import { describe, expect, it } from 'vitest';
import {
  ankiFetchLabel,
  ankiSettingsView,
  chooseAnkiNoteType,
  chooseAnkiProfile,
  insertAnkiPlaceholder,
  syncAnkiFields,
  type AnkiConfig,
  type AnkiInfo,
} from '../index';
import { createTestEngine } from './fixtures';

const info: AnkiInfo = {
  profiles: [
    {
      name: 'User 1',
      decks: ['Default', 'Japanese'],
      noteTypes: [
        { name: 'Basic', fields: ['Front', 'Back'] },
        { name: 'Mining', fields: ['Word', 'Reading', 'Meaning'] },
        { name: 'Bare', fields: [] },
      ],
    },
    { name: 'Other', decks: ['Vocab'], noteTypes: [{ name: 'Mining', fields: ['Word', 'Meaning'] }] },
  ],
};

const config: AnkiConfig = {
  profile: 'User 1',
  deck: 'Japanese',
  noteType: 'Basic',
  fields: [
    { name: 'Front', template: '{expression}' },
    { name: 'Back', template: '{reading}<br>{glossary}' },
  ],
};

describe('Anki settings view', () => {
  it('uses free text for everything without AnkiMobile info', () => {
    expect(ankiSettingsView(config, null)).toEqual({
      profile: { kind: 'text' },
      deck: { kind: 'text' },
      noteType: { kind: 'text' },
      fields: 'editable',
    });
  });

  it('shows dropdowns scoped to the chosen profile, with fixed fields', () => {
    expect(ankiSettingsView(config, info)).toEqual({
      profile: { kind: 'dropdown', options: ['User 1', 'Other'], stale: false },
      deck: { kind: 'dropdown', options: ['Default', 'Japanese'], stale: false },
      noteType: { kind: 'dropdown', options: ['Basic', 'Mining', 'Bare'], stale: false },
      fields: 'fixed',
    });
    expect(ankiSettingsView({ ...config, profile: 'Other' }, info).deck).toMatchObject({ options: ['Vocab'] });
  });

  it('flags saved values missing from the info as stale, but keeps them', () => {
    const view = ankiSettingsView({ ...config, deck: 'Gone', noteType: 'Old' }, info);
    expect(view.deck).toEqual({ kind: 'dropdown', options: ['Default', 'Japanese'], stale: true });
    expect(view.noteType).toMatchObject({ stale: true });
    expect(view.fields).toBe('editable');
    expect(ankiSettingsView({ ...config, profile: 'Gone' }, info).profile).toMatchObject({ stale: true });
  });

  it('falls back to free text for a deck or Note Type list that came back empty', () => {
    const empty: AnkiInfo = { profiles: [{ name: 'User 1', decks: [], noteTypes: [] }] };
    const view = ankiSettingsView(config, empty);
    expect(view.profile.kind).toBe('dropdown');
    expect(view.deck).toEqual({ kind: 'text' });
    expect(view.noteType).toEqual({ kind: 'text' });
  });

  it('keeps editable fields for a Note Type with an empty field list', () => {
    expect(ankiSettingsView({ ...config, noteType: 'Bare' }, info).fields).toBe('editable');
  });
});

describe('choosing a Note Type', () => {
  it('replaces the fields, keeping templates of same-named fields', () => {
    const c = chooseAnkiNoteType(
      { ...config, fields: [{ name: 'Reading', template: '{reading}' }, { name: 'X', template: 'x' }] },
      info,
      'Mining',
    );
    expect(c.noteType).toBe('Mining');
    expect(c.fields).toEqual([
      { name: 'Word', template: '' },
      { name: 'Reading', template: '{reading}' },
      { name: 'Meaning', template: '' },
    ]);
  });

  it('keeps the existing fields when the Note Type has no known fields', () => {
    expect(chooseAnkiNoteType(config, info, 'Bare').fields).toEqual(config.fields);
    expect(chooseAnkiNoteType(config, null, 'Mining').fields).toEqual(config.fields);
  });

  it('syncs fields to the Note Type loaded from a saved config', () => {
    const synced = syncAnkiFields({ ...config, fields: [{ name: 'Front', template: 'f' }] }, info);
    expect(synced.fields).toEqual([
      { name: 'Front', template: 'f' },
      { name: 'Back', template: '' },
    ]);
  });
});

describe('choosing a profile', () => {
  it('keeps Deck and Note Type that exist in the new profile', () => {
    const c = chooseAnkiProfile({ ...config, deck: 'Vocab', noteType: 'Mining' }, info, 'Other');
    expect(c).toMatchObject({ profile: 'Other', deck: 'Vocab', noteType: 'Mining' });
  });

  it('resets Deck and Note Type to the first entries when missing, re-deriving fields', () => {
    const c = chooseAnkiProfile(config, info, 'Other');
    expect(c).toMatchObject({ profile: 'Other', deck: 'Vocab', noteType: 'Mining' });
    expect(c.fields.map((f) => f.name)).toEqual(['Word', 'Meaning']);
  });

  it('only changes the profile when it is not in the info', () => {
    expect(chooseAnkiProfile(config, info, 'Typed')).toEqual({ ...config, profile: 'Typed' });
  });
});

describe('inserting a placeholder', () => {
  const at = (cursor?: number) =>
    insertAnkiPlaceholder({ ...config, fields: [{ name: 'F', template: 'ab<br>cd' }] }, 0, 'reading', cursor).fields[0]
      .template;

  it('inserts at the start, middle and end', () => {
    expect(at(0)).toBe('{reading}ab<br>cd');
    expect(at(2)).toBe('ab{reading}<br>cd');
    expect(at(8)).toBe('ab<br>cd{reading}');
  });

  it('appends without a cursor, and clamps an out-of-range cursor', () => {
    expect(at()).toBe('ab<br>cd{reading}');
    expect(at(99)).toBe('ab<br>cd{reading}');
  });

  it('only touches the chosen field', () => {
    expect(insertAnkiPlaceholder(config, 1, 'pitch').fields[0]).toEqual(config.fields[0]);
  });
});

describe('fetch button label', () => {
  const now = 10 * 86_400_000;
  it('invites a first fetch when nothing is remembered', () => {
    expect(ankiFetchLabel(null, now)).toBe('Fetch from AnkiMobile');
  });
  it('shows the relative age', () => {
    expect(ankiFetchLabel(now - 3 * 86_400_000, now)).toBe('Fetched from AnkiMobile 3 days ago · Refresh');
    expect(ankiFetchLabel(now - 86_400_000, now)).toBe('Fetched from AnkiMobile 1 day ago · Refresh');
    expect(ankiFetchLabel(now - 5 * 3_600_000, now)).toBe('Fetched from AnkiMobile 5 hours ago · Refresh');
    expect(ankiFetchLabel(now - 10_000, now)).toBe('Fetched from AnkiMobile just now · Refresh');
  });
});

describe('remembered AnkiMobile info', () => {
  it('is empty at first, then returns what was saved with its time, and a later save replaces it', () => {
    const ctx = createTestEngine();
    expect(ctx.engine.getAnkiInfo()).toBeNull();
    ctx.engine.saveAnkiInfo(info, 1000);
    expect(ctx.engine.getAnkiInfo()).toEqual({ info, fetchedAt: 1000 });
    const later: AnkiInfo = { profiles: [{ name: 'New', decks: ['D'], noteTypes: [] }] };
    ctx.engine.saveAnkiInfo(later, 2000);
    expect(ctx.reopen().getAnkiInfo()).toEqual({ info: later, fetchedAt: 2000 });
  });
});
