import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  SCAFFOLDING_THRESHOLDS,
  computeNextScaffoldingLevel,
} from '@/lib/services/scaffolding.service';

describe('scaffolding.service.ts — Fading Scaffolding Adaptation (FR-07 / SDD Algoritma 4)', () => {
  it('1. EXPLORER + metrik sangat mandiri naik tepat 1 tingkat ke BUILDER (upgraded), tidak pernah lompat ke ARCHITECT', () => {
    const result = computeNextScaffoldingLevel('EXPLORER', {
      failedEvalCount: 0,
      hintCount: 0,
      chatCount: 0,
      failedCodingCount: 0,
    });

    expect(result.previousLevel).toBe('EXPLORER');
    expect(result.nextLevel).toBe('BUILDER');
    expect(result.direction).toBe('upgraded');
    expect(result.reason).toContain('Level 2: Builder');
    expect(result.reason.toLowerCase()).not.toContain('navigator');
  });

  it('2. BUILDER + metrik sangat mandiri naik tepat 1 tingkat ke ARCHITECT (upgraded)', () => {
    const result = computeNextScaffoldingLevel('BUILDER', {
      failedEvalCount: 1,
      hintCount: 1,
      chatCount: 1,
      failedCodingCount: 2,
    });

    expect(result.previousLevel).toBe('BUILDER');
    expect(result.nextLevel).toBe('ARCHITECT');
    expect(result.direction).toBe('upgraded');
    expect(result.reason).toContain('Level 3: Architect');
  });

  it('3. ARCHITECT + metrik sangat mandiri tetap ARCHITECT (maintained, clamped batas atas)', () => {
    const result = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: 0,
      hintCount: 0,
      chatCount: 0,
      failedCodingCount: 0,
    });

    expect(result.previousLevel).toBe('ARCHITECT');
    expect(result.nextLevel).toBe('ARCHITECT');
    expect(result.direction).toBe('maintained');
    expect(result.reason).toContain('Level 3: Architect');
  });

  it('4. ARCHITECT + metrik kesulitan tinggi turun tepat 1 tingkat ke BUILDER (supported), tidak lompat ke EXPLORER', () => {
    const byEval = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: SCAFFOLDING_THRESHOLDS.SUPPORT_MIN_FAILED_EVALS, // 5
      hintCount: 2,
      chatCount: 2,
      failedCodingCount: 1,
    });

    expect(byEval.previousLevel).toBe('ARCHITECT');
    expect(byEval.nextLevel).toBe('BUILDER');
    expect(byEval.direction).toBe('supported');
    expect(byEval.reason).toContain('panduan lebih bertahap');
    expect(byEval.reason.toLowerCase()).not.toContain('turun karena');

    const byCoding = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: 0,
      hintCount: 0,
      chatCount: 0,
      failedCodingCount: SCAFFOLDING_THRESHOLDS.SUPPORT_MIN_FAILED_CODING, // 6
    });

    expect(byCoding.previousLevel).toBe('ARCHITECT');
    expect(byCoding.nextLevel).toBe('BUILDER');
    expect(byCoding.direction).toBe('supported');
  });

  it('5. BUILDER + metrik kesulitan tinggi turun tepat 1 tingkat ke EXPLORER (supported)', () => {
    const result = computeNextScaffoldingLevel('BUILDER', {
      failedEvalCount: 6,
      hintCount: 4,
      chatCount: 3,
      failedCodingCount: 7,
    });

    expect(result.previousLevel).toBe('BUILDER');
    expect(result.nextLevel).toBe('EXPLORER');
    expect(result.direction).toBe('supported');
    expect(result.reason).toContain('Level 1: Explorer');
    expect(result.reason).toContain('makin nyaman');
  });

  it('6. EXPLORER + metrik kesulitan tinggi tetap EXPLORER (maintained, clamped batas bawah)', () => {
    const result = computeNextScaffoldingLevel('EXPLORER', {
      failedEvalCount: 7,
      hintCount: 5,
      chatCount: 4,
      failedCodingCount: 8,
    });

    expect(result.previousLevel).toBe('EXPLORER');
    expect(result.nextLevel).toBe('EXPLORER');
    expect(result.direction).toBe('maintained');
    expect(result.reason).toContain('Level 1: Explorer');
  });

  it('7. zona deadband (metrik menengah) mempertahankan level saat ini (maintained)', () => {
    const builderDeadband = computeNextScaffoldingLevel('BUILDER', {
      failedEvalCount: 2,
      hintCount: 2,
      chatCount: 2,
      failedCodingCount: 3,
    });

    expect(builderDeadband.previousLevel).toBe('BUILDER');
    expect(builderDeadband.nextLevel).toBe('BUILDER');
    expect(builderDeadband.direction).toBe('maintained');

    const architectDeadband = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: 3,
      hintCount: 1,
      chatCount: 3,
      failedCodingCount: 4,
    });

    expect(architectDeadband.previousLevel).toBe('ARCHITECT');
    expect(architectDeadband.nextLevel).toBe('ARCHITECT');
    expect(architectDeadband.direction).toBe('maintained');
  });

  it('8. verifikasi exact boundary values antara upgrade vs deadband dan deadband vs support', () => {
    // Tepat di batas atas upgrade: failedEvalCount = 1, totalHelp = 2, failedCodingCount = 5 -> upgraded
    const exactUpgrade = computeNextScaffoldingLevel('EXPLORER', {
      failedEvalCount: 1,
      hintCount: 1,
      chatCount: 1,
      failedCodingCount: 5,
    });
    expect(exactUpgrade.nextLevel).toBe('BUILDER');
    expect(exactUpgrade.direction).toBe('upgraded');

    // Lewat 1 angka di failedEvalCount (2) -> deadband (maintained)
    const evalJustAboveUpgrade = computeNextScaffoldingLevel('EXPLORER', {
      failedEvalCount: 2,
      hintCount: 1,
      chatCount: 1,
      failedCodingCount: 0,
    });
    expect(evalJustAboveUpgrade.nextLevel).toBe('EXPLORER');
    expect(evalJustAboveUpgrade.direction).toBe('maintained');

    // Lewat 1 angka di totalHelp (3) -> deadband (maintained)
    const helpJustAboveUpgrade = computeNextScaffoldingLevel('EXPLORER', {
      failedEvalCount: 1,
      hintCount: 2,
      chatCount: 1,
      failedCodingCount: 0,
    });
    expect(helpJustAboveUpgrade.nextLevel).toBe('EXPLORER');
    expect(helpJustAboveUpgrade.direction).toBe('maintained');

    // Tepat di bawah ambang support: failedEvalCount = 4 dan failedCodingCount = 5 -> deadband (maintained)
    const justBelowSupport = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: 4,
      hintCount: 3,
      chatCount: 3,
      failedCodingCount: 5,
    });
    expect(justBelowSupport.nextLevel).toBe('ARCHITECT');
    expect(justBelowSupport.direction).toBe('maintained');

    // Tepat di ambang support failedEvalCount = 5 -> supported
    const exactSupportEval = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: 5,
      hintCount: 0,
      chatCount: 0,
      failedCodingCount: 0,
    });
    expect(exactSupportEval.nextLevel).toBe('BUILDER');
    expect(exactSupportEval.direction).toBe('supported');

    // Tepat di ambang support failedCodingCount = 6 -> supported (mengalahkan kriteria upgrade)
    const exactSupportCoding = computeNextScaffoldingLevel('ARCHITECT', {
      failedEvalCount: 0,
      hintCount: 0,
      chatCount: 0,
      failedCodingCount: 6,
    });
    expect(exactSupportCoding.nextLevel).toBe('BUILDER');
    expect(exactSupportCoding.direction).toBe('supported');
  });
});
