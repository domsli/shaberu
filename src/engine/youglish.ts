/** The YouGlish Link for an Expression: real-speaker clips of it (ADR-0004). */
export function youglishUrl(expression: string): string {
  return `https://youglish.com/pronounce/${encodeURIComponent(expression)}/japanese`;
}
