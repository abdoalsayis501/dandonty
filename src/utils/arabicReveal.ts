/**
 * Splits Arabic lines into intact word tokens (never splitting inside Arabic
 * words so cursive ligatures and contextual shaping remain 100% intact).
 * Attached emojis/punctuation stay grouped naturally with their token.
 */
export function splitPreservingArabicShaping(line: string): string[] {
  return line.split(' ').filter((token) => token.length > 0);
}
