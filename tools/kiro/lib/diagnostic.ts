/** Longest diagnostic line, in characters, before the text is cut with an ellipsis. */
export const MAX_DIAGNOSTIC_LENGTH = 300;

// eslint-disable-next-line no-control-regex -- stripping control characters is the point.
const CONTROL_CHARACTERS = /[\u{0}-\u{1F}\u{7F}-\u{9F}\u{2028}\u{2029}]+/gu;

/** One printable line: control characters become spaces; cut to MAX_DIAGNOSTIC_LENGTH. */
export function oneLine(text: string): string {
  const flat = text.replaceAll(CONTROL_CHARACTERS, " ").replaceAll(/ {2,}/gu, " ").trim();
  const chars = Array.from(flat); // code points, so a cut never splits a surrogate pair
  return chars.length > MAX_DIAGNOSTIC_LENGTH
    ? `${chars.slice(0, MAX_DIAGNOSTIC_LENGTH - 1).join("")}…`
    : flat;
}

/** Message of any thrown value, as one line. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return oneLine(`${error.name}: ${error.message}`);
  }
  try {
    return oneLine(String(error));
  } catch {
    return "unprintable error";
  }
}
