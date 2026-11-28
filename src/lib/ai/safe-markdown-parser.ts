export type InlineMarkdownToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string };

const WHITESPACE_REGEX = /\s/;
const WORD_CHAR_REGEX = /[A-Za-z0-9_]/;

function isWhitespace(ch: string | undefined): boolean {
  return ch !== undefined && WHITESPACE_REGEX.test(ch);
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_REGEX.test(ch);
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
 * 1. Inline code (`...`) — literal, termasuk tanda `*` di dalamnya
 * 2. Bold (`**...**`) — non-kosong, tidak diawali/diakhiri spasi
 * 3. Italic (`*...*`) — aturan flanking delimiter ketat agar ekspresi matematika (`2 * 3 * 4`, `harga * 0.1`) tetap literal
 * 4. Teks mentah (100% anti-XSS karena tidak pernah mem-parse HTML)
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

    // Prioritas 2: Bold (**...**)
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

    // Prioritas 3: Italic (*...*) dengan aturan flanking delimiter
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
