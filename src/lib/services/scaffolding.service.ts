import 'server-only';

import { SCAFFOLDING_LEVELS } from '@/lib/constants/levels';
import type { ScaffoldingLevelCode } from '@/lib/types/domain';

export interface MissionIndependenceMetrics {
  failedEvalCount: number;
  hintCount: number;
  chatCount: number;
  failedCodingCount: number;
}

export type ScaffoldingAdaptationDirection =
  | 'upgraded'
  | 'maintained'
  | 'supported';

export interface ScaffoldingAdaptationResult {
  previousLevel: ScaffoldingLevelCode;
  nextLevel: ScaffoldingLevelCode;
  direction: ScaffoldingAdaptationDirection;
  reason: string;
}

/**
 * Ambang batas deterministik Fading Scaffolding sesuai docs/SRS.md (FR-07)
 * dan docs/SDD.md (Algoritma 4):
 * - Upgrade (Fading): failedEvalCount <= 1 DAN (hintCount + chatCount) <= 2 (serta tidak masuk zona support)
 * - Support (Extra Scaffolding): failedEvalCount >= 5 ATAU failedCodingCount >= 6
 * - Deadband: semua kondisi di antara keduanya mempertahankan level aktif.
 */
export const SCAFFOLDING_THRESHOLDS = {
  UPGRADE_MAX_FAILED_EVALS: 1,
  UPGRADE_MAX_TOTAL_HELP: 2,
  SUPPORT_MIN_FAILED_EVALS: 5,
  SUPPORT_MIN_FAILED_CODING: 6,
} as const;

const RANK_TO_LEVEL: Readonly<Record<1 | 2 | 3, ScaffoldingLevelCode>> = {
  1: 'EXPLORER',
  2: 'BUILDER',
  3: 'ARCHITECT',
};

function sanitizeNonNegativeInt(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

/**
 * Menghitung level scaffolding berikutnya secara deterministik dengan batas
 * langkah ketat |delta rank| <= 1 (EXPLORER <-> BUILDER <-> ARCHITECT).
 */
export function computeNextScaffoldingLevel(
  currentLevel: ScaffoldingLevelCode,
  metrics: MissionIndependenceMetrics
): ScaffoldingAdaptationResult {
  const currentRank = SCAFFOLDING_LEVELS[currentLevel].rank;
  const failedEvalCount = sanitizeNonNegativeInt(metrics.failedEvalCount);
  const hintCount = sanitizeNonNegativeInt(metrics.hintCount);
  const chatCount = sanitizeNonNegativeInt(metrics.chatCount);
  const failedCodingCount = sanitizeNonNegativeInt(metrics.failedCodingCount);

  const totalHelp = hintCount + chatCount;

  const needsExtraSupport =
    failedEvalCount >= SCAFFOLDING_THRESHOLDS.SUPPORT_MIN_FAILED_EVALS ||
    failedCodingCount >= SCAFFOLDING_THRESHOLDS.SUPPORT_MIN_FAILED_CODING;

  const qualifiesForUpgrade =
    !needsExtraSupport &&
    failedEvalCount <= SCAFFOLDING_THRESHOLDS.UPGRADE_MAX_FAILED_EVALS &&
    totalHelp <= SCAFFOLDING_THRESHOLDS.UPGRADE_MAX_TOTAL_HELP;

  if (qualifiesForUpgrade) {
    if (currentRank >= 3) {
      return {
        previousLevel: currentLevel,
        nextLevel: 'ARCHITECT',
        direction: 'maintained',
        reason:
          'Kemandirianmu luar biasa! Kamu sudah berada di Level 3: Architect dan siap mempertahankan ketajaman analisismu di misi berikutnya.',
      };
    }

    const nextRank = (currentRank + 1) as 2 | 3;
    const nextLevel = RANK_TO_LEVEL[nextRank];

    const reason =
      nextLevel === 'BUILDER'
        ? 'Kemandirianmu di misi ini sangat baik! Di misi berikutnya, AI Mentor beralih ke Level 2: Builder agar kamu semakin terbiasa menyusun pola algoritma sendiri.'
        : 'Penalaranmu sangat mandiri dan rapi! Di misi berikutnya, AI Mentor beralih ke Level 3: Architect untuk menantangmu pada kasus ekstrem dan efisiensi algoritma.';

    return {
      previousLevel: currentLevel,
      nextLevel,
      direction: 'upgraded',
      reason,
    };
  }

  if (needsExtraSupport) {
    if (currentRank <= 1) {
      return {
        previousLevel: currentLevel,
        nextLevel: 'EXPLORER',
        direction: 'maintained',
        reason:
          'Kerja bagus sudah menuntaskan misi ini sampai selesai! AI Mentor akan tetap memberikan panduan bertahap di Level 1: Explorer pada misi berikutnya agar makin nyaman.',
      };
    }

    const nextRank = (currentRank - 1) as 1 | 2;
    const nextLevel = RANK_TO_LEVEL[nextRank];

    const reason =
      nextLevel === 'EXPLORER'
        ? 'Hebat kamu terus mencoba sampai seluruh pengujian lulus! AI Mentor akan memberikan panduan lebih bertahap di Level 1: Explorer pada misi berikutnya agar makin nyaman.'
        : 'Kerja kerasmu di misi ini patut diapresiasi! AI Mentor akan memberikan panduan lebih bertahap di Level 2: Builder pada misi berikutnya agar makin nyaman.';

    return {
      previousLevel: currentLevel,
      nextLevel,
      direction: 'supported',
      reason,
    };
  }

  const currentLabel = SCAFFOLDING_LEVELS[currentLevel].label;
  return {
    previousLevel: currentLevel,
    nextLevel: currentLevel,
    direction: 'maintained',
    reason: `Progres belajarmu stabil di ${currentLabel}. AI Mentor mempertahankan gaya bimbingan saat ini agar ritme belajarmu tetap optimal.`,
  };
}
