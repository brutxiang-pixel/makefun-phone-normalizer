import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Fastest Phone Normalizer
//
// One phone number per input line, one normalized result per output line.
// Rules:
//   - separators (space, tab, "-", ".", "(", ")", "/") are stripped
//   - a leading "00" international prefix becomes "+"
//   - a bare 10-digit North American number gets "+1" prepended
//   - an 11-digit number starting with "1" gets "+" prepended
//   - an extension suffix ("x123" / "ext. 123") is preserved as "x123"
//   - anything invalid produces an empty line
//
// Speed: one pass over the input Buffer, byte by byte. No regex, no
// per-line strings or arrays: digits/extension collect into fixed scratch
// buffers and results write straight into one preallocated output Buffer.
// A line that is provably invalid is skipped with a native indexOf jump
// to its newline.
// I/O (assumption, to confirm against the official kit): input path from
// argv[2], else "/input" if it exists, else stdin; output path from
// argv[3], else "/output" when a file input was used, else stdout.

function processAll(data: Buffer): Buffer {
  const n: number = data.length;
  if (n === 0) return Buffer.alloc(0);
  // Output is at most ~1.4x the input (worst case: bare 10-digit lines
  // gain "+1" and a newline); 2x + slack is a safe upper bound.
  const out: Buffer = Buffer.allocUnsafe(n * 2 + 16);
  let pos: number = 0;

  const digits: Uint8Array = new Uint8Array(17); // 15 max + "00" prefix
  const ext: Uint8Array = new Uint8Array(10);
  let dLen: number = 0;
  let eLen: number = 0;
  let plus: boolean = false;
  let inExt: boolean = false;

  // Emit the current line's result (or nothing, if invalid) + "\n".
  const finalize = (valid: boolean): void => {
    if (valid && !(inExt && eLen === 0)) {
      let start: number = 0;
      let prefix: number = 0; // 0 = invalid, 1 = "+", 2 = "+1"
      if (plus) {
        // international: 7-15 digits, country code never starts with '0'
        if (dLen >= 7 && dLen <= 15 && digits[0] !== 48) prefix = 1;
      } else if (dLen >= 2 && digits[0] === 48 && digits[1] === 48) {
        // "00" international prefix -> "+"
        const rest: number = dLen - 2;
        if (rest >= 7 && rest <= 15 && digits[2] !== 48) {
          prefix = 1;
          start = 2;
        }
      } else if (dLen === 10) {
        prefix = 2; // bare North American number
      } else if (dLen === 11 && digits[0] === 49) {
        prefix = 1; // North American with leading country code '1'
      }
      if (prefix !== 0) {
        out[pos++] = 43; // '+'
        if (prefix === 2) out[pos++] = 49; // '1'
        for (let j: number = start; j < dLen; j++) out[pos++] = digits[j];
        if (eLen > 0) {
          out[pos++] = 120; // 'x'
          for (let j: number = 0; j < eLen; j++) out[pos++] = ext[j];
        }
      }
    }
    out[pos++] = 10; // '\n'
    dLen = 0;
    eLen = 0;
    plus = false;
    inExt = false;
  };

  let i: number = 0;
  // skip a UTF-8 BOM if present
  if (n >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) i = 3;

  for (; i < n; i++) {
    const c: number = data[i];
    if (c >= 48 && c <= 57) {
      // '0'-'9'
      if (inExt) {
        if (eLen === 10) {
          i = skipLine(data, i, n);
          finalize(false);
          continue;
        }
        ext[eLen++] = c;
      } else {
        if (dLen === 17) {
          i = skipLine(data, i, n);
          finalize(false);
          continue;
        }
        digits[dLen++] = c;
      }
    } else if (c === 10) {
      // '\n': end of line
      finalize(true);
    } else if (inExt) {
      // only separators may appear inside the extension part
      if (c !== 32 && c !== 9 && c !== 13 && c !== 46 && c !== 45) {
        i = skipLine(data, i, n);
        finalize(false);
      }
    } else if (c === 43) {
      // '+', only once and before any digit
      if (plus || dLen > 0) {
        i = skipLine(data, i, n);
        finalize(false);
      } else {
        plus = true;
      }
    } else if (c === 120 || c === 88) {
      // 'x' / 'X' extension marker
      if (dLen === 0) {
        i = skipLine(data, i, n);
        finalize(false);
      } else {
        inExt = true;
      }
    } else if (c === 101 || c === 69) {
      // 'e' / 'E': only valid as "ext"
      const c1: number = i + 1 < n ? data[i + 1] : 0;
      const c2: number = i + 2 < n ? data[i + 2] : 0;
      if (
        dLen === 0 ||
        !((c1 === 120 || c1 === 88) && (c2 === 116 || c2 === 84))
      ) {
        i = skipLine(data, i, n);
        finalize(false);
      } else {
        i += 2;
        inExt = true;
      }
    } else if (
      c === 32 || // space
      c === 9 || // tab
      c === 13 || // CR (CRLF input)
      c === 45 || // '-'
      c === 46 || // '.'
      c === 40 || // '('
      c === 41 || // ')'
      c === 47 // '/'
    ) {
      // separator: skip
    } else {
      // any other byte makes the number invalid
      i = skipLine(data, i, n);
      finalize(false);
    }
  }
  // Last line without a trailing newline. i === n means the scan ended
  // naturally; i === n + 1 means an invalid last line was already
  // finalized by the skip-to-EOF path, so it must not emit again.
  if (i === n && data[n - 1] !== 10) finalize(true);
  return out.subarray(0, pos);
}

// Index of the newline ending the line containing byte i, or n at EOF
// (the caller's loop increment then leaves i === n + 1, marking the line
// as already finalized). The caller finalizes the line itself, so the
// newline byte is consumed here.
function skipLine(data: Buffer, i: number, n: number): number {
  const nl: number = data.indexOf(10, i);
  return nl === -1 ? n : nl;
}

const inArg: string | undefined = process.argv[2];
const outArg: string | undefined = process.argv[3];
let data: Buffer;
let usedFileInput: boolean = false;
if (inArg !== undefined) {
  data = readFileSync(inArg);
  usedFileInput = true;
} else if (existsSync("/input")) {
  data = readFileSync("/input");
  usedFileInput = true;
} else {
  data = readFileSync(0); // stdin
}
const result: Buffer = processAll(data);
if (outArg !== undefined) {
  writeFileSync(outArg, result);
} else if (usedFileInput) {
  writeFileSync("/output", result);
} else {
  process.stdout.write(result);
}
