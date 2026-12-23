/** A small reader for PDF page instructions: enough to find colours and images and leave everything else untouched. */
export interface Op {
  name: string;
  /** Raw operand text, in order. */
  args: string[];
  start: number;
  end: number;
}

const isSpace = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = (c: number) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;

export function readOps(s: string): Op[] {
  const ops: Op[] = [];
  const n = s.length;
  let i = 0;
  let args: string[] = [];
  let first = -1;

  const token = (): string | null => {
    for (;;) {
      while (i < n && isSpace(s.charCodeAt(i))) i++;
      if (s[i] !== '%') break;
      while (i < n && s[i] !== '\n' && s[i] !== '\r') i++;
    }
    if (i >= n) return null;
    const from = i;
    const c = s[i];
    if (c === '(') {
      let depth = 0;
      do {
        if (s[i] === '\\') i++;
        else if (s[i] === '(') depth++;
        else if (s[i] === ')') depth--;
        i++;
      } while (i < n && depth > 0);
    } else if (c === '<' && s[i + 1] !== '<') {
      while (i < n && s[i] !== '>') i++;
      i++;
    } else if (c === '<' || (c === '>' && s[i + 1] === '>')) i += 2;
    else if (c === '[' || c === ']' || c === '{' || c === '}' || c === ')' || c === '>') i++;
    else {
      i++;
      while (i < n && !isSpace(s.charCodeAt(i)) && !isDelim(s.charCodeAt(i))) i++;
    }
    return s.slice(from, i);
  };

  let depth = 0;
  for (;;) {
    const t = token();
    if (t === null) break;
    const start = i - t.length;
    if (first < 0) first = start;
    if (t === '[' || t === '<<') depth++;
    else if (t === ']' || t === '>>') depth--;
    if (depth > 0 || t === ']' || t === '>>' || /^[-+.\d/(<]/.test(t) || t === 'true' || t === 'false' || t === 'null') {
      args.push(t);
      continue;
    }
    if (t === 'BI') {
      // An inline image: skip its binary data, which can look like anything.
      const id = /\sID[\s]/g;
      id.lastIndex = i;
      const m = id.exec(s);
      const end = /[\s]EI(?=[\s]|$)/g;
      end.lastIndex = m ? m.index + 4 : i;
      const e = end.exec(s);
      i = e ? e.index + e[0].length : n;
    }
    ops.push({ name: t, args, start: first, end: i });
    args = [];
    first = -1;
  }
  return ops;
}

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** a, then b. */
export const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
