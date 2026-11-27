const KATAKANA_START = 0x30a1; // ァ
const KATAKANA_END = 0x30f6; // ヶ
const KATAKANA_TO_HIRAGANA_OFFSET = 0x60;

/**
 * Converts katakana to hiragana, leaving every other character as-is. Used for
 * matching only, so that katakana and hiragana count as the same.
 */
export function toHiragana(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (code >= KATAKANA_START && code <= KATAKANA_END && code !== 0x30f5 && code !== 0x30f6) {
      out += String.fromCodePoint(code - KATAKANA_TO_HIRAGANA_OFFSET);
    } else {
      out += ch;
    }
  }
  return out;
}

const JAPANESE_PATTERN = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ々〆ー]/u;

/** Whether the text contains any kana or kanji. */
export function containsJapanese(text: string): boolean {
  return JAPANESE_PATTERN.test(text);
}
