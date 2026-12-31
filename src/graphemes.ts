// Splits text into user-perceived characters (graphemes), so an emoji like
// 👨‍👩‍👧 or 👍🏽 counts as one. Uses the built-in Intl.Segmenter; on the rare
// device without it, falls back to code points (close, but multi-part emoji
// count as several).

let segmenter: Intl.Segmenter | null | undefined;

function getSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined) {
    segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  }
  return segmenter;
}

export function splitGraphemes(text: string): string[] {
  const s = getSegmenter();
  if (!s) return Array.from(text);
  return Array.from(s.segment(text), (part) => part.segment);
}

export function countGraphemes(text: string): number {
  return splitGraphemes(text).length;
}
