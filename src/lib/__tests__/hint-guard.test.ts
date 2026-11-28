import { describe, expect, it } from 'vitest';

import {
  HINT_COOLDOWN_MS,
  HINT_IDLE_MS,
  HINT_MIN_DELTA_CHARS,
  HINT_MIN_LENGTH,
  computeChangedChars,
  fnv1a32,
  shouldTriggerAutoHint,
} from '@/lib/ai/hint-guard';

describe('hint-guard.ts — Algoritma 2 Client-Side Auto-Hint Guard', () => {
  it('menjaga konstanta guard sesuai SRS & SDD (12s idle, 20 min len, 25 delta, 35s cooldown)', () => {
    expect(HINT_IDLE_MS).toBe(12_000);
    expect(HINT_MIN_LENGTH).toBe(20);
    expect(HINT_MIN_DELTA_CHARS).toBe(25);
    expect(HINT_COOLDOWN_MS).toBe(35_000);
  });

  it('fnv1a32 bersifat deterministik dan peka terhadap perubahan 1 karakter', () => {
    const hash1 = fnv1a32('Mamat berangkat pukul 06.35');
    const hash2 = fnv1a32('Mamat berangkat pukul 06.35');
    const hashChanged = fnv1a32('Mamat berangkat pukul 06.36');

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hashChanged);
    expect(hash1).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(hash1)).toBe(true);
  });

  it('computeChangedChars mendeteksi penambahan, penghapusan, dan pengeditan in-place panjang sama', () => {
    expect(computeChangedChars('halo dunia', 'halo dunia')).toBe(0);

    // Penambahan 30 karakter
    expect(
      computeChangedChars('Mamat pergi', `Mamat pergi${'x'.repeat(30)}`)
    ).toBe(30);

    // Penghapusan 28 karakter
    expect(
      computeChangedChars(`${'a'.repeat(28)} selesai`, ' selesai')
    ).toBe(28);

    // Pengeditan in-place di tengah dengan panjang persis sama (26 karakter berubah)
    const before = `AWAL_${'a'.repeat(26)}_AKHIR`;
    const after = `AWAL_${'b'.repeat(26)}_AKHIR`;
    expect(before.length).toBe(after.length);
    expect(computeChangedChars(before, after)).toBe(26);
  });

  it('shouldTriggerAutoHint menolak teks < 20 karakter (too_short) dan meloloskan pemicuan pertama >= 20 karakter', () => {
    const tooShort = shouldTriggerAutoHint({
      text: '   terlalu pendek   ',
      lastSentText: null,
      lastSentHash: null,
      lastSentAt: 0,
      now: 100_000,
    });
    expect(tooShort).toEqual({ allowed: false, reason: 'too_short' });

    const firstValidText =
      'Mamat berangkat jam 06.35 dan harus tiba maksimal 25 menit.';
    const firstValid = shouldTriggerAutoHint({
      text: firstValidText,
      lastSentText: null,
      lastSentHash: null,
      lastSentAt: 0,
      now: 100_000,
    });
    expect(firstValid.allowed).toBe(true);
    expect(firstValid.currentHash).toBe(fnv1a32(firstValidText));
  });

  it('shouldTriggerAutoHint menolak unchanged, cooldown (< 35s), dan delta_too_small (< 25 chars), lalu lolos setelah keduanya terpenuhi', () => {
    const baseText =
      'Mamat berangkat pukul 06.35 saat hujan deras dan tidak banjir.';
    const baseHash = fnv1a32(baseText);
    const sentAt = 1_000_000;

    // 1. Unchanged hash
    const unchanged = shouldTriggerAutoHint({
      text: `  ${baseText}  `,
      lastSentText: baseText,
      lastSentHash: baseHash,
      lastSentAt: sentAt,
      now: sentAt + 60_000,
    });
    expect(unchanged.allowed).toBe(false);
    expect(unchanged.reason).toBe('unchanged');

    // 2. Cooldown (< 35.000 ms) walau perubahan teks > 25 karakter
    const bigAddition = `${baseText} Jadi dia memilih Jalur B karena waktu tempuhnya 25 menit.`;
    const duringCooldown = shouldTriggerAutoHint({
      text: bigAddition,
      lastSentText: baseText,
      lastSentHash: baseHash,
      lastSentAt: sentAt,
      now: sentAt + 34_999,
    });
    expect(duringCooldown.allowed).toBe(false);
    expect(duringCooldown.reason).toBe('cooldown');

    // 3. Delta terlalu kecil (< 25 karakter) walau cooldown sudah lewat
    const smallEdit = `${baseText} Ok.`;
    const tooSmallDelta = shouldTriggerAutoHint({
      text: smallEdit,
      lastSentText: baseText,
      lastSentHash: baseHash,
      lastSentAt: sentAt,
      now: sentAt + 40_000,
    });
    expect(tooSmallDelta.allowed).toBe(false);
    expect(tooSmallDelta.reason).toBe('delta_too_small');

    // 4. Lolos kembali setelah >= 35.000 ms DAN perubahan >= 25 karakter
    const allowedAgain = shouldTriggerAutoHint({
      text: bigAddition,
      lastSentText: baseText,
      lastSentHash: baseHash,
      lastSentAt: sentAt,
      now: sentAt + 35_000,
    });
    expect(allowedAgain.allowed).toBe(true);
    expect(allowedAgain.currentHash).toBe(fnv1a32(bigAddition));
  });
});
