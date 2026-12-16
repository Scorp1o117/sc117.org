// Text that comes from outside the site (a supporter's name or message) is cleaned here before
// anything stores or renders it. The page and the admin page both paint it with textContent, so
// this is the second line of defence, not the only one.

const TAG = /<[^>]*>/g;
// C0 and C1 controls, zero-width characters, line and paragraph separators, BOM
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029\uFEFF]/g;

export const NAME_MAX = 40;
export const MESSAGE_MAX = 200;

/** Strips HTML tags and invisible characters, collapses whitespace and cuts to maxLength
 *  code points (so an emoji is never cut in half). */
export function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  const text = value
    .replace(TAG, "")
    .replace(/[<>]/g, "")
    .replace(INVISIBLE, "")
    .replace(/\s+/g, " ")
    .trim();
  const points = Array.from(text);
  return points.length > maxLength ? points.slice(0, maxLength).join("").trim() : text;
}
