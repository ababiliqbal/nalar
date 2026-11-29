import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/services/auth.service', () => ({
  getSessionFromCookies: vi.fn(),
}));

vi.mock('@/lib/services/mission-gate.service', () => ({
  assertStageAccess: vi.fn(),
  getStudentCurrentLevel: vi.fn(),
  markStagePassed: vi.fn(),
  saveStageDraft: vi.fn(),
}));

vi.mock('@/lib/services/telemetry.service', () => ({
  logAiInteraction: vi.fn(),
  logCodeExecution: vi.fn(),
  incrementMissionMetric: vi.fn(),
}));

vi.mock('@/lib/ai/gemini-pool', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/gemini-pool')>();
  return {
    ...actual,
    getGeminiKeyPool: vi.fn(),
  };
});

import { POST as postCodingSubmit } from '@/app/api/missions/[missionId]/coding/submit/route';
import {
  buildDeterministicDebuggingFallback,
  verifyCodingTestContract,
} from '@/lib/ai/coding-feedback';
import {
  AllKeysExhaustedError,
  getGeminiKeyPool,
  type IGeminiKeyPool,
} from '@/lib/ai/gemini-pool';
import { getMissionById } from '@/lib/missions';
import {
  mapInteractionLogsToTimeline,
  type InteractionLogInput,
} from '@/lib/missions/mentor-timeline';
import type { PythonTestCaseResult } from '@/lib/pyodide/types';
import { getSessionFromCookies } from '@/lib/services/auth.service';
import {
  assertStageAccess,
  getStudentCurrentLevel,
  markStagePassed,
  saveStageDraft,
} from '@/lib/services/mission-gate.service';
import {
  incrementMissionMetric,
  logAiInteraction,
  logCodeExecution,
} from '@/lib/services/telemetry.service';

const MOCK_SESSION = {
  studentId: 'student-uuid-3c2',
  currentLevel: 'BUILDER' as const,
  pretestCompleted: true,
  iat: 1_700_000_000,
  exp: 1_700_604_800,
};

const MISSION_1 = getMissionById(1)!;

function makeAllPassedResults(): PythonTestCaseResult[] {
  return MISSION_1.stages.coding.testCases.map((tc) => ({
    id: tc.id,
    label: tc.label,
    isEdgeCase: tc.isEdgeCase,
    passed: true,
    errorMessage: null,
  }));
}

function makeSubmitRequest(body: unknown): Request {
  return new Request('http://localhost/api/missions/1/coding/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeMockSuccessPool(replyText: string): IGeminiKeyPool {
  return {
    async executeWithFailover<T>() {
      return {
        result: replyText as unknown as T,
        keyAlias: 'key_0',
        modelUsed: 'gemini-3.5-flash-lite',
        latencyMs: 140,
      };
    },
  };
}

describe('POST /api/missions/[missionId]/coding/submit & coding-feedback.ts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSessionFromCookies).mockResolvedValue(MOCK_SESSION);
    vi.mocked(assertStageAccess).mockResolvedValue({ allowed: true });
    vi.mocked(getStudentCurrentLevel).mockResolvedValue('BUILDER');
    vi.mocked(saveStageDraft).mockResolvedValue({
      savedAt: '2026-11-29T02:00:00.000Z',
    });
    vi.mocked(logCodeExecution).mockResolvedValue(undefined);
    vi.mocked(logAiInteraction).mockResolvedValue(undefined);
    vi.mocked(incrementMissionMetric).mockResolvedValue(undefined);
    vi.mocked(markStagePassed).mockResolvedValue({ nextStage: null });
    vi.mocked(getGeminiKeyPool).mockReturnValue(
      makeMockSuccessPool(
        'Hebat! Seluruh test case Misi 1 sudah lulus. Sekarang siap-siap mengisi refleksi akhir misi ya.'
      )
    );
  });

  it('1. menolak tanpa sesi (401) dan menolak tahap coding terkunci (403)', async () => {
    vi.mocked(getSessionFromCookies).mockResolvedValueOnce(null);

    const unauthRes = await postCodingSubmit(
      makeSubmitRequest({
        code: 'def pilih_rute(h, b, u): return "Jalur A"',
        stdout: '',
        stderr: '',
        errorType: null,
        errorMessage: null,
        errorLine: null,
        timedOut: false,
        executionMs: 25,
        testResults: makeAllPassedResults(),
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(unauthRes.status).toBe(401);
    expect(logCodeExecution).not.toHaveBeenCalled();

    vi.mocked(assertStageAccess).mockResolvedValueOnce({
      allowed: false,
      redirectUrl: '/missions/1/evaluation?notice=stage-locked',
    });

    const lockedRes = await postCodingSubmit(
      makeSubmitRequest({
        code: 'def pilih_rute(h, b, u): return "Jalur A"',
        stdout: '',
        stderr: '',
        errorType: null,
        errorMessage: null,
        errorLine: null,
        timedOut: false,
        executionMs: 25,
        testResults: makeAllPassedResults(),
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(lockedRes.status).toBe(403);
    expect(logCodeExecution).not.toHaveBeenCalled();
    expect(markStagePassed).not.toHaveBeenCalled();
  });

  it('2. verifyCodingTestContract menolak klaim parsial (2 dari seluruh test case) maupun duplikat ID', () => {
    const partialResults = makeAllPassedResults().slice(0, 2);
    const partialCheck = verifyCodingTestContract(MISSION_1, {
      timedOut: false,
      errorType: null,
      testResults: partialResults,
    });

    expect(partialCheck.testsTotal).toBe(
      MISSION_1.stages.coding.testCases.length
    );
    expect(partialCheck.testsTotal).toBeGreaterThanOrEqual(5);
    expect(partialCheck.testsPassed).toBe(2);
    expect(partialCheck.verifiedAllPassed).toBe(false);
    expect(partialCheck.hasContractMismatch).toBe(true);

    // Duplikasi ID yang sama juga wajib ditolak sebagai verifiedAllPassed = false
    const allResults = makeAllPassedResults();
    const duplicatedResults = [...allResults, allResults[0]];
    const dupCheck = verifyCodingTestContract(MISSION_1, {
      timedOut: false,
      errorType: null,
      testResults: duplicatedResults,
    });

    expect(dupCheck.verifiedAllPassed).toBe(false);
    expect(dupCheck.hasContractMismatch).toBe(true);
  });

  it('3. saat timedOut: true wajib mengembalikan allPassed: false, mencatat code_execution_logs, dan TIDAK memanggil markStagePassed', async () => {
    const res = await postCodingSubmit(
      makeSubmitRequest({
        code: 'while True:\n    pass',
        stdout: '',
        stderr: 'TimeoutError: Program melebihi batas 4 detik',
        errorType: 'TimeoutError',
        errorMessage: 'Program melebihi batas 4 detik',
        errorLine: null,
        timedOut: true,
        executionMs: 4000,
        // Bahkan jika klien memalsukan semua passed: true, server wajib menolak karena timedOut: true
        testResults: makeAllPassedResults(),
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      allPassed: boolean;
      codingPassed: boolean;
      testsPassed: number;
      testsTotal: number;
    };

    expect(data.allPassed).toBe(false);
    expect(data.codingPassed).toBe(false);
    expect(data.testsPassed).toBe(0);
    expect(data.testsTotal).toBe(MISSION_1.stages.coding.testCases.length);
    expect(logCodeExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: MOCK_SESSION.studentId,
        missionId: 1,
        errorType: 'TimeoutError',
        allPassed: false,
        executionTimeMs: 4000,
      })
    );
    expect(incrementMissionMetric).toHaveBeenCalledWith(
      MOCK_SESSION.studentId,
      1,
      'coding_attempts_count'
    );
    expect(markStagePassed).not.toHaveBeenCalled();
  });

  it('4. saat seluruh test case misi cocok & lulus tanpa error/timeout -> mencatat log, menandai coding_passed, dan mengembalikan codingPassed: true', async () => {
    const sampleCode = [
      'def pilih_rute(hujan, banjir, punya_uang):',
      '    if not hujan:',
      '        return "Jalur A"',
      '    if not banjir:',
      '        return "Jalur B"',
      '    if punya_uang:',
      '        return "Jalur C"',
      '    return "Tidak Ada Jalur Aman"',
    ].join('\n');

    const res = await postCodingSubmit(
      makeSubmitRequest({
        code: sampleCode,
        stdout: '',
        stderr: '',
        errorType: null,
        errorMessage: null,
        errorLine: null,
        timedOut: false,
        executionMs: 38,
        testResults: makeAllPassedResults(),
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      allPassed: boolean;
      testsPassed: number;
      testsTotal: number;
      feedbackMessage: string;
      source: string;
      codingPassed: boolean;
    };

    expect(data).toEqual({
      allPassed: true,
      testsPassed: MISSION_1.stages.coding.testCases.length,
      testsTotal: MISSION_1.stages.coding.testCases.length,
      feedbackMessage:
        'Hebat! Seluruh test case Misi 1 sudah lulus. Sekarang siap-siap mengisi refleksi akhir misi ya.',
      source: 'ai',
      codingPassed: true,
    });

    expect(saveStageDraft).toHaveBeenCalledWith(
      MOCK_SESSION.studentId,
      1,
      'coding',
      sampleCode
    );
    expect(logCodeExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: MOCK_SESSION.studentId,
        missionId: 1,
        allPassed: true,
        passedTests: MISSION_1.stages.coding.testCases.length,
        totalTests: MISSION_1.stages.coding.testCases.length,
      })
    );
    expect(markStagePassed).toHaveBeenCalledWith(
      MOCK_SESSION.studentId,
      1,
      'coding'
    );
    expect(logAiInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: MOCK_SESSION.studentId,
        missionId: 1,
        stage: 'coding',
        interactionType: 'coding_feedback',
        source: 'ai',
        isPassed: true,
      })
    );
  });

  it('5. Graceful Degradation: saat AllKeysExhaustedError, endpoint tetap HTTP 200, menyimpan log & codingPassed, dan mengembalikan source: "fallback"', async () => {
    const exhaustedPool: IGeminiKeyPool = {
      async executeWithFailover() {
        throw new AllKeysExhaustedError('Seluruh kunci API sedang cooldown');
      },
    };
    vi.mocked(getGeminiKeyPool).mockReturnValue(exhaustedPool);

    const failedTests = makeAllPassedResults().map((tc, idx) =>
      idx === 0
        ? { ...tc, passed: false, errorMessage: 'SyntaxError: expected ":"' }
        : { ...tc, passed: false, errorMessage: 'SyntaxError: expected ":"' }
    );

    const res = await postCodingSubmit(
      makeSubmitRequest({
        code: 'def pilih_rute(hujan, banjir, punya_uang)\n    return "Jalur A"',
        stdout: '',
        stderr: 'SyntaxError: expected ":" (line 1)',
        errorType: 'SyntaxError',
        errorMessage: 'expected ":"',
        errorLine: 1,
        timedOut: false,
        executionMs: 14,
        testResults: failedTests,
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      allPassed: boolean;
      codingPassed: boolean;
      source: string;
      feedbackMessage: string;
    };

    expect(data.allPassed).toBe(false);
    expect(data.codingPassed).toBe(false);
    expect(data.source).toBe('fallback');
    expect(data.feedbackMessage).toContain('baris 1');
    expect(data.feedbackMessage).toContain(':');
    // Anti-spoiler: fallback tidak menuliskan kode solusi lengkap
    expect(data.feedbackMessage).not.toContain('return "Jalur B"');

    expect(logCodeExecution).toHaveBeenCalledTimes(1);
    expect(logAiInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        interactionType: 'coding_feedback',
        source: 'fallback',
        modelUsed: null,
        keyAlias: null,
        isPassed: false,
      })
    );

    // Uji helper fallback untuk kegagalan test case edge case
    const edgeFallback = buildDeterministicDebuggingFallback({
      errorType: 'AssertionError',
      errorLine: null,
      allPassed: false,
      testResults: [
        {
          id: 'm1-t6',
          label: 'Semua jalur gagal',
          isEdgeCase: true,
          passed: false,
          errorMessage: 'AssertionError',
        },
      ],
    });
    expect(edgeFallback).toContain('Semua jalur gagal');
    expect(edgeFallback).toContain('edge case');
  });

  it('6. memastikan logAiInteraction menyensor PII (email/NISN) dan tidak membawa data identitas pribadi siswa', async () => {
    const codeWithAccidentalPii = [
      '# Dibuat oleh 0012345678 / siswa@sekolah.sch.id',
      'def pilih_rute(hujan, banjir, punya_uang):',
      '    return "Jalur B"',
    ].join('\n');

    const res = await postCodingSubmit(
      makeSubmitRequest({
        code: codeWithAccidentalPii,
        stdout: '',
        stderr: '',
        errorType: null,
        errorMessage: null,
        errorLine: null,
        timedOut: false,
        executionMs: 19,
        testResults: makeAllPassedResults(),
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(200);
    expect(logAiInteraction).toHaveBeenCalledTimes(1);

    const loggedArg = vi.mocked(logAiInteraction).mock.calls[0]?.[0];
    expect(loggedArg).toBeDefined();
    expect(loggedArg?.inputText).not.toContain('0012345678');
    expect(loggedArg?.inputText).not.toContain('siswa@sekolah.sch.id');
    expect(loggedArg?.inputText).toContain('[NISN_DISENSOR]');
    expect(loggedArg?.inputText).toContain('[EMAIL_DISENSOR]');
  });

  it('7. mapInteractionLogsToTimeline memetakan log coding_feedback dengan badgeLabel agar tetap tampil setelah refresh', () => {
    const rawLogs: InteractionLogInput[] = [
      {
        id: 'log-coding-2',
        interaction_type: 'coding_feedback',
        input_text: 'def pilih_rute(...): ...',
        response_text: 'Cek lagi kondisi saat semua jalur tidak aman ya.',
        structured_result_json: {
          allPassed: false,
          testsPassed: 5,
          testsTotal: 6,
        },
        created_at: '2026-11-29T02:10:00.000Z',
      },
      {
        id: 'log-chat-1',
        interaction_type: 'chat',
        input_text: 'Kenapa kasus terakhir gagal?',
        response_text: 'Coba lihat apa yang dikembalikan jika semua syarat salah.',
        structured_result_json: null,
        created_at: '2026-11-29T02:05:00.000Z',
      },
    ];

    const timeline = mapInteractionLogsToTimeline(rawLogs);

    expect(timeline).toHaveLength(3);
    expect(timeline[0]?.kind).toBe('user');
    expect(timeline[1]?.kind).toBe('assistant');
    expect(timeline[2]).toEqual({
      id: 'log-coding-2:coding_feedback',
      kind: 'assistant',
      text: 'Cek lagi kondisi saat semua jalur tidak aman ya.',
      badgeLabel: 'Umpan Balik Koding',
      createdAt: '2026-11-29T02:10:00.000Z',
    });
  });
});
