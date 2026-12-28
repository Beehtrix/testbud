/**
 * The text of a `$'…'` string (ANSI-C quoting), as bash decodes it. Pure: read
 * by `./shell-syntax.ts`, the one reader of a shell word.
 */

/** One escape of `$'…'`, by bash's own grammar (`ansicstr` in its `strtrans.c`). */
const ANSI_C_ESCAPE =
  /\\(?:[abeEfnrtv\\'"?]|[0-7]{1,3}|x\{\p{AHex}*\}?|x\p{AHex}{1,2}|[uU]\p{AHex}{1,8}|c\\\\|c[^])/gu;

const ONE_CHARACTER: ReadonlyMap<string, string> = new Map([
  ["a", "\x07"],
  ["b", "\b"],
  ["e", "\x1b"],
  ["E", "\x1b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
  ["v", "\v"],
  ["\\", "\\"],
  ["'", "'"],
  ['"', '"'],
  ["?", "?"],
]);

/** The text of `$'…'`. An escape that gives a NUL ends it: bash holds C strings. */
export const decodeAnsiC = (raw: string): string =>
  raw.replace(ANSI_C_ESCAPE, decodeEscape).split("\0", 1).join("");

function decodeEscape(sequence: string): string {
  const digits = sequence.slice(2).replace(/[{}]/g, "");
  const kind = sequence.charAt(1);
  switch (kind) {
    case "x":
      return byte(parseInt(`0${digits.slice(-2)}`, 16));
    case "u": // four digits at most: any more are text
      return codePoint(parseInt(digits.slice(0, 4), 16)) + digits.slice(4);
    case "U":
      return codePoint(parseInt(digits, 16));
    case "c":
      return control(sequence.slice(2));
    default:
      return (
        ONE_CHARACTER.get(kind) ?? byte(parseInt(sequence.slice(1), 8) & 0xff)
      );
  }
}

/** `\cX`: the first byte of X as a control character, the rest as they are. */
function control(target: string): string {
  const [first = 0, ...rest] = new TextEncoder().encode(target.slice(0, 2));
  const code = target.startsWith("?") ? 0x7f : first & 0x1f;
  return [code, ...(first < 0x80 ? [] : rest)].map(byte).join("");
}

/** A code point UTF-8 cannot hold reads as the replacement character. */
const codePoint = (n: number): string =>
  n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)
    ? "\ufffd"
    : String.fromCodePoint(n);

/**
 * One byte. `$'\xc3\xa9'` is two bytes of ONE character, so a byte past ASCII
 * is held as a lone surrogate until {@link joinBytes} sees the whole word.
 */
const byte = (n: number): string =>
  String.fromCharCode(n < 0x80 ? n : 0xdc00 + n);

/** Every run of held bytes, decoded as the UTF-8 it is. */
export const joinBytes = (value: string): string =>
  value.replace(/[\udc80-\udcff]+/gu, (run) =>
    new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      Uint8Array.from(run, (c) => c.charCodeAt(0) - 0xdc00),
    ),
  );
