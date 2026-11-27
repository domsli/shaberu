import { describe, expect, it } from 'vitest';
import { youglishUrl } from '../index';

describe('YouGlish Link', () => {
  it('links to the URL-encoded Expression', () => {
    expect(youglishUrl('家族')).toBe('https://youglish.com/pronounce/%E5%AE%B6%E6%97%8F/japanese');
  });

  it('uses the kana Expression of a kana-only Entry', () => {
    expect(youglishUrl('すごい')).toBe('https://youglish.com/pronounce/%E3%81%99%E3%81%94%E3%81%84/japanese');
  });

  it('escapes characters that would break the path', () => {
    expect(youglishUrl('A/B?')).toBe('https://youglish.com/pronounce/A%2FB%3F/japanese');
  });
});
