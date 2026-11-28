import { describe, expect, it } from 'vitest';

import { createSseBufferParser } from '@/lib/ai/sse-parser';

describe('sse-parser.ts — Parser Buffer SSE Streaming Murni', () => {
  it('1. mem-parse satu chunk normal berisi delta dan done', () => {
    const parser = createSseBufferParser();

    const events = parser.push(
      'data: {"delta":"Halo siswa!"}\n\ndata: {"done":true}\n\n'
    );

    expect(events).toEqual([
      { type: 'delta', text: 'Halo siswa!' },
      { type: 'done' },
    ]);
    expect(parser.flush()).toEqual([]);
  });

  it('2. menyambungkan satu JSON event yang terpotong di tengah dua chunk', () => {
    const parser = createSseBufferParser();

    const first = parser.push('data: {"del');
    expect(first).toEqual([]);

    const second = parser.push('ta":"Coba cek cabang else ya."}\n\n');
    expect(second).toEqual([
      { type: 'delta', text: 'Coba cek cabang else ya.' },
    ]);
  });

  it('3. memisahkan beberapa event yang menempel dalam satu chunk termasuk format CRLF', () => {
    const parser = createSseBufferParser();

    const events = parser.push(
      'data: {"delta":"Langkah 1. "}\r\n\r\ndata: {"delta":"Langkah 2."}\r\n\r\ndata: {"done":true}\r\n\r\n'
    );

    expect(events).toEqual([
      { type: 'delta', text: 'Langkah 1. ' },
      { type: 'delta', text: 'Langkah 2.' },
      { type: 'done' },
    ]);
  });

  it('4. menjaga karakter multi-byte UTF-8 dan emoji tetap utuh saat terpecah lintas byte dengan TextDecoder({ stream: true })', () => {
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const parser = createSseBufferParser();

    const fullSseBytes = encoder.encode(
      'data: {"delta":"Mantap 🎯 logikamu tepat!"}\n\ndata: {"done":true}\n\n'
    );

    // Potong tepat di tengah-tengah byte emoji 🎯 (4-byte UTF-8)
    const emojiStart = fullSseBytes.findIndex((b) => b === 0xf0);
    expect(emojiStart).toBeGreaterThan(0);

    const part1 = fullSseBytes.slice(0, emojiStart + 2);
    const part2 = fullSseBytes.slice(emojiStart + 2);

    const events1 = parser.push(decoder.decode(part1, { stream: true }));
    const events2 = parser.push(decoder.decode(part2, { stream: true }));
    const flushed = parser.push(decoder.decode()).concat(parser.flush());

    expect([...events1, ...events2, ...flushed]).toEqual([
      { type: 'delta', text: 'Mantap 🎯 logikamu tepat!' },
      { type: 'done' },
    ]);
  });

  it('5. mengabaikan baris kosong, komentar SSE, dan JSON rusak tanpa crash serta memproses event error valid', () => {
    const parser = createSseBufferParser();

    const events = parser.push(
      [
        ': heartbeat comment',
        '',
        'event: ping',
        '',
        'data: {json rusak tidak tertutup',
        '',
        'data: {"error":"AI Mentor sedang antre sebentar."}',
        '',
        'data: {"delta":"Tetap lanjut aman"}',
        '',
      ].join('\n')
    );

    const flushed = parser.flush();

    expect([...events, ...flushed]).toEqual([
      { type: 'error', message: 'AI Mentor sedang antre sebentar.' },
      { type: 'delta', text: 'Tetap lanjut aman' },
    ]);
  });
});
