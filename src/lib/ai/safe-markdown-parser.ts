export interface InlineMathSegment {
  kind: 'text' | 'sup' | 'sub';
  value: string;
}

export type InlineMarkdownToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'math'; raw: string; segments: InlineMathSegment[] }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string };

const WHITESPACE_REGEX = /\s/;
const WORD_CHAR_REGEX = /[A-Za-z0-9_]/;
const DIGIT_REGEX = /[0-9]/;
const HTML_TAG_LIKE_REGEX = /<\/?[a-zA-Z][a-zA-Z0-9-]*(\s[^>\n]*)?\/?>/;
const MATH_SIGNAL_REGEX =
  /(\\[A-Za-z]+|[\^_=<>+\-*/]|[A-Za-z]\([^)]+\))/;
const CURRENCY_PROSE_REGEX =
  /^\d[\d.,]*\s+(?:dan|atau|hingga|sampai|sd|to|and|or)\b/i;

const LATEX_REPLACEMENTS: readonly [RegExp, string][] = [
  [/\\approx(?![A-Za-z])/g, '≈'],
  [/\\times(?![A-Za-z])/g, '×'],
  [/\\div(?![A-Za-z])/g, '÷'],
  [/\\leq(?![A-Za-z])/g, '≤'],
  [/\\le(?![A-Za-z])/g, '≤'],
  [/\\geq(?![A-Za-z])/g, '≥'],
  [/\\ge(?![A-Za-z])/g, '≥'],
  [/\\neq(?![A-Za-z])/g, '≠'],
  [/\\ne(?![A-Za-z])/g, '≠'],
  [/\\cdot(?![A-Za-z])/g, '·'],
  [/\\rightarrow(?![A-Za-z])/g, '→'],
  [/\\to(?![A-Za-z])/g, '→'],
  [/\\log(?![A-Za-z])/g, 'log'],
];

function isWhitespace(ch: string | undefined): boolean {
  return ch !== undefined && WHITESPACE_REGEX.test(ch);
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_REGEX.test(ch);
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && DIGIT_REGEX.test(ch);
}

function isScriptChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

/**
 * Mengonversi ekspresi matematika LaTeX ringan menjadi segmen Unicode + sup/sub
 * murni untuk dirender sebagai React node tanpa library eksternal dan tanpa HTML.
 */
export function formatInlineMathSegments(expr: string): InlineMathSegment[] {
  let normalized = expr;
  for (const [pattern, replacement] of LATEX_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }
  normalized = normalized.replace(/\s{2,}/g, ' ');

  const segments: InlineMathSegment[] = [];
  const pushSegment = (kind: InlineMathSegment['kind'], value: string) => {
    if (value.length === 0) {
      return;
    }
    const last = segments[segments.length - 1];
    if (kind === 'text' && last && last.kind === 'text') {
      last.value += value;
    } else {
      segments.push({ kind, value });
    }
  };

  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === '^' || ch === '_') {
      const kind: 'sup' | 'sub' = ch === '^' ? 'sup' : 'sub';
      const next = normalized[i + 1];

      if (next === '{') {
        const closeBrace = normalized.indexOf('}', i + 2);
        if (closeBrace > i + 2) {
          pushSegment(kind, normalized.slice(i + 2, closeBrace));
          i = closeBrace + 1;
          continue;
        }
      } else if (isScriptChar(next)) {
        pushSegment(kind, next);
        i += 2;
        continue;
      }
    }

    pushSegment('text', ch);
    i += 1;
  }

  return segments;
}

function isValidInlineMathContent(inner: string): boolean {
  if (inner.length === 0 || inner.includes('\n')) {
    return false;
  }
  // Tolak markup HTML seperti <script> agar selalu diperlakukan sebagai teks biasa
  if (HTML_TAG_LIKE_REGEX.test(inner)) {
    return false;
  }
  // Tolak frasa mata uang seperti "5 dan"
  if (CURRENCY_PROSE_REGEX.test(inner)) {
    return false;
  }
  // Wajib mengandung sinyal matematika / command LaTeX / operator
  return MATH_SIGNAL_REGEX.test(inner);
}

function findClosingInlineMath(text: string, contentStart: number): number {
  for (let idx = contentStart; idx < text.length; idx += 1) {
    const ch = text[idx];
    if (ch === '\n') {
      return -1;
    }
    if (ch === '$' && text[idx - 1] !== '\\') {
      if (idx === contentStart) {
        return -1;
      }
      if (isWhitespace(text[idx - 1])) {
        return -1;
      }
      // Jika tepat setelah `$` penutup adalah angka (misal "$5-$10"), itu bukan inline math
      if (isDigit(text[idx + 1])) {
        return -1;
      }
      return idx;
    }
  }
  return -1;
}

function findClosingBold(text: string, contentStart: number): number {
  for (let idx = contentStart + 1; idx < text.length - 1; idx += 1) {
    if (text[idx] === '\n') {
      return -1;
    }
    if (
      text[idx] === '*' &&
      text[idx + 1] === '*' &&
      !isWhitespace(text[idx - 1]) &&
      text[idx - 1] !== '*'
    ) {
      return idx;
    }
  }
  return -1;
}

function findClosingItalic(text: string, contentStart: number): number {
  for (let idx = contentStart + 1; idx < text.length; idx += 1) {
    if (text[idx] === '\n') {
      return -1;
    }
    if (text[idx] === '*') {
      // Lewati pasangan '**' agar tidak memotong delimiter bold
      if (text[idx + 1] === '*') {
        idx += 1;
        continue;
      }
      if (
        !isWhitespace(text[idx - 1]) &&
        text[idx - 1] !== '*' &&
        !isWordChar(text[idx + 1])
      ) {
        return idx;
      }
    }
  }
  return -1;
}

/**
 * Tokenizer inline Markdown murni dengan urutan prioritas Maximal Munch:
 * 1. Inline code (`...`) — literal, termasuk tanda `*` dan `$` di dalamnya
 * 2. Inline math (`$...$`) — ketat anti-mata-uang & anti-HTML, konversi Unicode + sup/sub
 * 3. Bold (`**...**`) — non-kosong, tidak diawali/diakhiri spasi
 * 4. Italic (`*...*`) — aturan flanking delimiter ketat agar ekspresi matematika (`2 * 3 * 4`, `harga * 0.1`) tetap literal
 * 5. Teks mentah (100% anti-XSS karena tidak pernah mem-parse HTML)
 */
export function parseInlineTokens(text: string): InlineMarkdownToken[] {
  const tokens: InlineMarkdownToken[] = [];

  const pushText = (segment: string) => {
    if (segment.length === 0) {
      return;
    }
    const last = tokens[tokens.length - 1];
    if (last && last.type === 'text') {
      last.text += segment;
    } else {
      tokens.push({ type: 'text', text: segment });
    }
  };

  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    // Prioritas 1: Inline code (`...`)
    if (ch === '`') {
      const closeIdx = text.indexOf('`', i + 1);
      if (closeIdx > i + 1 && !text.slice(i + 1, closeIdx).includes('\n')) {
        tokens.push({
          type: 'code',
          text: text.slice(i + 1, closeIdx),
        });
        i = closeIdx + 1;
        continue;
      }
      pushText('`');
      i += 1;
      continue;
    }

    // Prioritas 2: Inline math ($...$) dengan aturan ketat anti-false-positive mata uang & anti-XSS
    if (ch === '$') {
      const nextChar = text[i + 1];
      if (
        nextChar !== undefined &&
        nextChar !== '$' &&
        !isWhitespace(nextChar) &&
        nextChar !== '\n'
      ) {
        const closeIdx = findClosingInlineMath(text, i + 1);
        if (closeIdx > i + 1) {
          const inner = text.slice(i + 1, closeIdx);
          if (isValidInlineMathContent(inner)) {
            tokens.push({
              type: 'math',
              raw: inner,
              segments: formatInlineMathSegments(inner),
            });
            i = closeIdx + 1;
            continue;
          }
        }
      }
      pushText('$');
      i += 1;
      continue;
    }

    // Prioritas 3: Bold (**...**)
    if (ch === '*' && text[i + 1] === '*') {
      const firstInner = text[i + 2];
      if (
        firstInner !== undefined &&
        firstInner !== '*' &&
        !isWhitespace(firstInner) &&
        firstInner !== '\n'
      ) {
        const closeIdx = findClosingBold(text, i + 2);
        if (closeIdx > i + 2) {
          tokens.push({
            type: 'bold',
            text: text.slice(i + 2, closeIdx),
          });
          i = closeIdx + 2;
          continue;
        }
      }
      pushText('**');
      i += 2;
      continue;
    }

    // Prioritas 4: Italic (*...*) dengan aturan flanking delimiter
    if (ch === '*') {
      const prevChar = i > 0 ? text[i - 1] : undefined;
      const nextChar = text[i + 1];

      if (
        prevChar !== '*' &&
        !isWordChar(prevChar) &&
        nextChar !== undefined &&
        nextChar !== '*' &&
        !isWhitespace(nextChar) &&
        nextChar !== '\n'
      ) {
        const closeIdx = findClosingItalic(text, i + 1);
        if (closeIdx > i + 1) {
          tokens.push({
            type: 'italic',
            text: text.slice(i + 1, closeIdx),
          });
          i = closeIdx + 1;
          continue;
        }
      }

      pushText('*');
      i += 1;
      continue;
    }

    pushText(ch);
    i += 1;
  }

  return tokens;
}
