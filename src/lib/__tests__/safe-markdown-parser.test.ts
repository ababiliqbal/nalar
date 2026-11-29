import { describe, expect, it } from 'vitest';

import {
  formatInlineMathSegments,
  parseInlineTokens,
} from '@/lib/ai/safe-markdown-parser';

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

  it('7. mem-parse ($2^x \\approx 1000$) menjadi token math dengan segmen 2, sup(x), dan ≈ 1000 tanpa $ atau \\approx tersisa', () => {
    const tokens = parseInlineTokens('Langkah maksimum ($2^x \\approx 1000$).');

    expect(tokens).toEqual([
      { type: 'text', text: 'Langkah maksimum (' },
      {
        type: 'math',
        raw: '2^x \\approx 1000',
        segments: [
          { kind: 'text', value: '2' },
          { kind: 'sup', value: 'x' },
          { kind: 'text', value: ' ≈ 1000' },
        ],
      },
      { type: 'text', text: ').' },
    ]);
  });

  it('8. mem-parse $O(\\log n)$ dan $O(n^2)$ menjadi segmen Unicode dan superskrip bersih', () => {
    const tokens = parseInlineTokens(
      'Binary Search $O(\\log n)$ jauh lebih cepat dari $O(n^2)$.'
    );

    expect(tokens).toEqual([
      { type: 'text', text: 'Binary Search ' },
      {
        type: 'math',
        raw: 'O(\\log n)',
        segments: [{ kind: 'text', value: 'O(log n)' }],
      },
      { type: 'text', text: ' jauh lebih cepat dari ' },
      {
        type: 'math',
        raw: 'O(n^2)',
        segments: [
          { kind: 'text', value: 'O(n' },
          { kind: 'sup', value: '2' },
          { kind: 'text', value: ')' },
        ],
      },
      { type: 'text', text: '.' },
    ]);
  });

  it('9. mem-parse $a \\leq b \\times 2$ dan subskrip $x_{i+1} = x_i$ secara akurat', () => {
    const tokens = parseInlineTokens('Syarat $a \\leq b \\times 2$ terpenuhi.');

    expect(tokens).toEqual([
      { type: 'text', text: 'Syarat ' },
      {
        type: 'math',
        raw: 'a \\leq b \\times 2',
        segments: [{ kind: 'text', value: 'a ≤ b × 2' }],
      },
      { type: 'text', text: ' terpenuhi.' },
    ]);

    expect(formatInlineMathSegments('x_{i+1} = x_i \\to 2^{10}')).toEqual([
      { kind: 'text', value: 'x' },
      { kind: 'sub', value: 'i+1' },
      { kind: 'text', value: ' = x' },
      { kind: 'sub', value: 'i' },
      { kind: 'text', value: ' → 2' },
      { kind: 'sup', value: '10' },
    ]);
  });

  it('10. tidak salah mendeteksi teks mata uang seperti Harga $5 dan $10 sebagai math', () => {
    expect(parseInlineTokens('Harga $5 dan $10 di kantin.')).toEqual([
      { type: 'text', text: 'Harga $5 dan $10 di kantin.' },
    ]);

    expect(parseInlineTokens('Biaya Rp $5-$10 per item.')).toEqual([
      { type: 'text', text: 'Biaya Rp $5-$10 per item.' },
    ]);

    // Inline code dengan tanda $ tetap literal sebagai code
    expect(parseInlineTokens('`$2^x$`')).toEqual([
      { type: 'code', text: '$2^x$' },
    ]);
  });

  it('11. menjaga input berbahaya $<script>alert(1)</script>$ tetap dirender aman sebagai teks biasa', () => {
    expect(parseInlineTokens('$<script>alert(1)</script>$')).toEqual([
      { type: 'text', text: '$<script>alert(1)</script>$' },
    ]);
  });
});
