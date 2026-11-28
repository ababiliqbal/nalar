export const HINT_IDLE_MS = 12_000;
export const HINT_MIN_LENGTH = 20;
export const HINT_MIN_DELTA_CHARS = 25;
export const HINT_COOLDOWN_MS = 35_000;

export type AutoHintRejectReason =
  | 'too_short'
  | 'unchanged'
  | 'delta_too_small'
  | 'cooldown';

export interface AutoHintTriggerParams {
  text: string;
  lastSentText: string | null;
  lastSentHash: number | null;
  lastSentAt: number;
  now: number;
}

export interface AutoHintDecision {
  allowed: boolean;
  reason?: AutoHintRejectReason;
  currentHash?: number;
}

/**
 * Hash non-kriptografi FNV-1a 32-bit deterministik.
 * Kompleksitas: O(L) waktu, O(1) ruang.
 */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;

  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return hash >>> 0;
}

/**
 * Menghitung jumlah karakter berubah antara dua teks dalam O(L) waktu dan O(1) ruang
 * dengan memotong common prefix dan common suffix.
 * Mendeteksi penambahan, penghapusan, maupun pengeditan in-place dengan panjang sama.
 */
export function computeChangedChars(
  prevText: string,
  nextText: string
): number {
  const prevLen = prevText.length;
  const nextLen = nextText.length;
  const minLen = Math.min(prevLen, nextLen);

  let prefix = 0;
  while (
    prefix < minLen &&
    prevText.charCodeAt(prefix) === nextText.charCodeAt(prefix)
  ) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = minLen - prefix;
  while (
    suffix < maxSuffix &&
    prevText.charCodeAt(prevLen - 1 - suffix) ===
      nextText.charCodeAt(nextLen - 1 - suffix)
  ) {
    suffix += 1;
  }

  const prevRemLen = prevLen - prefix - suffix;
  const nextRemLen = nextLen - prefix - suffix;

  return Math.max(prevRemLen, nextRemLen);
}

/**
 * Menentukan apakah Auto-Hint layak dipicu setelah masa idle 12 detik berakhir
 * (Algoritma 2 SDD Bagian 4.2).
 */
export function shouldTriggerAutoHint(
  params: AutoHintTriggerParams
): AutoHintDecision {
  const { text, lastSentText, lastSentHash, lastSentAt, now } = params;
  const trimmed = text.trim();

  if (trimmed.length < HINT_MIN_LENGTH) {
    return { allowed: false, reason: 'too_short' };
  }

  const currentHash = fnv1a32(trimmed);

  if (lastSentHash !== null) {
    if (currentHash === lastSentHash) {
      return { allowed: false, reason: 'unchanged', currentHash };
    }

    if (now - lastSentAt < HINT_COOLDOWN_MS) {
      return { allowed: false, reason: 'cooldown', currentHash };
    }

    const changedChars = computeChangedChars(lastSentText ?? '', trimmed);
    if (changedChars < HINT_MIN_DELTA_CHARS) {
      return { allowed: false, reason: 'delta_too_small', currentHash };
    }
  }

  return { allowed: true, currentHash };
}
