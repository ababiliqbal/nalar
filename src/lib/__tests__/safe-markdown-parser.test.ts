import { describe, expect, it } from 'vitest';

import { parseInlineTokens } from '@/lib/ai/safe-markdown-parser';

describe('safe-markdown-parser.ts — Tokenizer Inline Markdown Aman (Maximal Munch)', () => {
  it('1. mem-parse *INPUT* dan *edge case* menjadi token italic', () => {
    expect(parseInlineTokens('*INPUT*')).toEqual([
      { type: 'italic', text: 'INPUT' },
    ]);

    expect(parseInlineTokens('Perhatikan *edge case* pada tahap ini.')).toEqual([
      { type: 'text', text: 'Perhatikan ' },
      { type: 'italic', text: 'edge case' },
      { type: 'text', text: ' pada tahap ini.' },
    ]);
  });

  it('2. mem-parse **Jalur A** menjadi token bold (bukan 2 italic kosong)', () => {
    expect(parseInlineTokens('**Jalur A**')).toEqual([
      { type: 'bold', text: 'Jalur A' },
    ]);

    // Delimiter bold berisi spasi/kosong tidak menjadi italic palsu
    expect(parseInlineTokens('** **')).toEqual([
      { type: 'text', text: '** **' },
    ]);
  });

  it('3. menjaga ekspresi matematika/Python 2 * 3 * 4 dan harga * 0.1 tetap berupa token text literal', () => {
    expect(parseInlineTokens('2 * 3 * 4')).toEqual([
      { type: 'text', text: '2 * 3 * 4' },
    ]);

    expect(parseInlineTokens('diskon = harga * 0.1')).toEqual([
      { type: 'text', text: 'diskon = harga * 0.1' },
    ]);

    expect(parseInlineTokens('hasil a*b + c*d tetap literal')).toEqual([
      { type: 'text', text: 'hasil a*b + c*d tetap literal' },
    ]);
  });

  it('4. mem-parse `a * b` menjadi token code literal tanpa memicu italic', () => {
    expect(parseInlineTokens('`a * b`')).toEqual([
      { type: 'code', text: 'a * b' },
    ]);

    expect(parseInlineTokens('`**bukan bold**`')).toEqual([
      { type: 'code', text: '**bukan bold**' },
    ]);
  });

  it('5. mem-parse campuran italic, bold, dan inline code dalam satu kalimat secara presisi', () => {
    expect(
      parseInlineTokens('Cek *INPUT* untuk **Jalur A** dengan `x * 2`.')
    ).toEqual([
      { type: 'text', text: 'Cek ' },
      { type: 'italic', text: 'INPUT' },
      { type: 'text', text: ' untuk ' },
      { type: 'bold', text: 'Jalur A' },
      { type: 'text', text: ' dengan ' },
      { type: 'code', text: 'x * 2' },
      { type: 'text', text: '.' },
    ]);
  });

  it('6. menjaga tag HTML mentah <script>alert(1)</script> tetap berupa token text aman (anti-XSS)', () => {
    expect(parseInlineTokens('<script>alert(1)</script>')).toEqual([
      { type: 'text', text: '<script>alert(1)</script>' },
    ]);

    expect(parseInlineTokens('<img src=x onerror=alert(1)>')).toEqual([
      { type: 'text', text: '<img src=x onerror=alert(1)>' },
    ]);
  });
});
