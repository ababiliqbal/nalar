import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/services/auth.service', () => ({
  SESSION_COOKIE_NAME: 'nalar_session',
  SESSION_MAX_AGE_SECONDS: 604800,
  getSessionFromCookies: vi.fn(),
  signSessionToken: vi.fn(),
}));

vi.mock('@/lib/db/supabase-admin', () => ({
  getSupabaseAdmin: vi.fn(),
}));

import { POST as postCompleteMission } from '@/app/api/missions/[missionId]/complete/route';
import {
  buildAutoHintPrompt,
  buildCodingFeedbackPrompt,
  buildMentorChatPrompt,
  buildRubricEvaluationPrompt,
} from '@/lib/ai/prompt-builder';
import { getSupabaseAdmin } from '@/lib/db/supabase-admin';
import { MISSIONS } from '@/lib/missions';
import {
  getSessionFromCookies,
  signSessionToken,
} from '@/lib/services/auth.service';
import {
  assertStageAccess,
  getDashboardData,
  markStagePassed,
} from '@/lib/services/mission-gate.service';
import type { ScaffoldingLevelCode } from '@/lib/types/domain';

interface InMemoryStudentRow {
  id: string;
  nama: string;
  nisn: string;
  kelas: string;
  sekolah: string;
  initial_level: ScaffoldingLevelCode;
  current_level: ScaffoldingLevelCode;
  pretest_score: number;
  pretest_completed_at: string;
}

interface InMemoryProgressRow {
  student_id: string;
  mission_id: number;
  status: 'locked' | 'active' | 'completed';
  current_stage: 'logic' | 'analysis' | 'evaluation' | 'coding';
  logic_passed: boolean;
  analysis_passed: boolean;
  evaluation_passed: boolean;
  coding_passed: boolean;
  reflection_text: string | null;
  failed_eval_count: number;
  hint_count: number;
  chat_count: number;
  coding_attempts_count: number;
  started_at: string | null;
  completed_at: string | null;
  updated_at?: string;
}

interface InMemoryStore {
  student: InMemoryStudentRow;
  progress: InMemoryProgressRow[];
  levelHistory: ScaffoldingLevelCode[];
}

function createJourneyStore(
  initialLevel: ScaffoldingLevelCode = 'EXPLORER'
): InMemoryStore {
  const studentId = 'student-journey-uuid-001';
  return {
    student: {
      id: studentId,
      nama: 'Siswa Uji Regresi',
      nisn: '0099999999',
      kelas: 'X-IPA-1',
      sekolah: 'SMA Negeri Uji',
      initial_level: initialLevel,
      current_level: initialLevel,
      pretest_score: initialLevel === 'EXPLORER' ? 1 : 4,
      pretest_completed_at: '2026-11-29T01:00:00.000Z',
    },
    progress: [1, 2, 3, 4, 5].map((missionId) => ({
      student_id: studentId,
      mission_id: missionId,
      status: missionId === 1 ? 'active' : 'locked',
      current_stage: 'logic',
      logic_passed: false,
      analysis_passed: false,
      evaluation_passed: false,
      coding_passed: false,
      reflection_text: null,
      failed_eval_count: 0,
      hint_count: 0,
      chat_count: 0,
      coding_attempts_count: 1,
      started_at: missionId === 1 ? '2026-11-29T01:05:00.000Z' : null,
      completed_at: null,
    })),
    levelHistory: [],
  };
}

function createInMemorySupabase(store: InMemoryStore) {
  return {
    from(table: string) {
      if (table === 'mission_progress') {
        return {
          select() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              order() {
                return chain;
              },
              async returns<T>() {
                const rows = store.progress
                  .filter((row) =>
                    Object.entries(filters).every(
                      ([k, v]) =>
                        (row as unknown as Record<string, unknown>)[k] === v
                    )
                  )
                  .sort((a, b) => a.mission_id - b.mission_id)
                  .map((row) => ({ ...row }));
                return { data: rows as unknown as T, error: null };
              },
            };
            return chain;
          },
          update(patch: Record<string, unknown>) {
            const filters: Record<string, unknown> = {};
            const apply = async () => {
              for (const row of store.progress) {
                const matched = Object.entries(filters).every(
                  ([k, v]) =>
                    (row as unknown as Record<string, unknown>)[k] === v
                );
                if (matched) {
                  Object.assign(row, patch);
                }
              }
              return { error: null };
            };
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              then(
                onFulfilled: (value: { error: null }) => unknown,
                onRejected?: (reason: unknown) => unknown
              ) {
                return apply().then(onFulfilled, onRejected);
              },
            };
            return chain;
          },
          async upsert() {
            return { error: null };
          },
        };
      }

      if (table === 'students') {
        return {
          select() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              async maybeSingle<T>() {
                if (filters.id === store.student.id) {
                  return {
                    data: { ...store.student } as unknown as T,
                    error: null,
                  };
                }
                return { data: null, error: null };
              },
            };
            return chain;
          },
          update(patch: Record<string, unknown>) {
            const filters: Record<string, unknown> = {};
            const apply = async () => {
              if (
                filters.id === store.student.id &&
                typeof patch.current_level === 'string'
              ) {
                store.student.current_level =
                  patch.current_level as ScaffoldingLevelCode;
                store.levelHistory.push(store.student.current_level);
              }
              return { error: null };
            };
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              then(
                onFulfilled: (value: { error: null }) => unknown,
                onRejected?: (reason: unknown) => unknown
              ) {
                return apply().then(onFulfilled, onRejected);
              },
            };
            return chain;
          },
        };
      }

      throw new Error(`Unexpected table in regression mock: ${table}`);
    },
  };
}

interface CompleteRouteJson {
  ok: boolean;
  alreadyCompleted: boolean;
  missionId: number;
  nextMissionId: number | null;
  nextMissionUrl: string | null;
  allMissionsCompleted: boolean;
  adaptation: {
    previousLevel: ScaffoldingLevelCode;
    nextLevel: ScaffoldingLevelCode;
    direction: 'upgraded' | 'maintained' | 'supported';
    reason: string;
    previousLabel: string;
    nextLabel: string;
  };
}

async function runCompleteRoute(
  store: InMemoryStore,
  missionId: number,
  reflectionText: string
): Promise<{ status: number; data: CompleteRouteJson }> {
  vi.mocked(getSessionFromCookies).mockResolvedValueOnce({
    studentId: store.student.id,
    currentLevel: store.student.current_level,
    pretestCompleted: true,
    iat: 1_700_000_000,
    exp: 1_700_604_800,
  });

  const req = new Request(
    `http://localhost/api/missions/${missionId}/complete`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reflectionText }),
    }
  );

  const res = await postCompleteMission(req, {
    params: Promise.resolve({ missionId: String(missionId) }),
  });

  return {
    status: res.status,
    data: (await res.json()) as CompleteRouteJson,
  };
}

async function passAllFourStages(
  studentId: string,
  missionId: 1 | 2 | 3 | 4 | 5
): Promise<void> {
  const stages = ['logic', 'analysis', 'evaluation', 'coding'] as const;
  for (const stage of stages) {
    const access = await assertStageAccess(studentId, missionId, stage);
    expect(access.allowed).toBe(true);
    await markStagePassed(studentId, missionId, stage);
  }
}

describe('Full Journey Regression Suite (Misi 1 s.d. Misi 5, Adaptasi Multi-Misi, & Zero-PII)', () => {
  let store: InMemoryStore;

  beforeEach(() => {
    vi.clearAllMocks();
    store = createJourneyStore('EXPLORER');
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      createInMemorySupabase(store) as unknown as ReturnType<
        typeof getSupabaseAdmin
      >
    );
    vi.mocked(signSessionToken).mockResolvedValue('updated-session-jwt');
  });

  it('1. Alur Lintas 5 Misi Berurutan: dari EXPLORER (0%) hingga tuntas Misi 5 (100%, 5/5) dengan batas akhir bersih', async () => {
    const initialDash = await getDashboardData(store.student.id);
    expect(initialDash?.completedCount).toBe(0);
    expect(initialDash?.percent).toBe(0);
    expect(initialDash?.missions.map((m) => m.status)).toEqual([
      'active',
      'locked',
      'locked',
      'locked',
      'locked',
    ]);

    for (const missionId of [1, 2, 3, 4, 5] as const) {
      await passAllFourStages(store.student.id, missionId);

      const { status, data } = await runCompleteRoute(
        store,
        missionId,
        `Refleksi penyelesaian Misi ${missionId}: saya belajar mengecek kasus batas dengan teliti.`
      );

      expect(status).toBe(200);
      expect(data.ok).toBe(true);
      expect(data.alreadyCompleted).toBe(false);
      expect(data.missionId).toBe(missionId);

      if (missionId < 5) {
        expect(data.allMissionsCompleted).toBe(false);
        expect(data.nextMissionId).toBe(missionId + 1);
        expect(data.nextMissionUrl).toBe(`/missions/${missionId + 1}/logic`);

        const nextMissionAccess = await assertStageAccess(
          store.student.id,
          missionId + 1,
          'logic'
        );
        expect(nextMissionAccess.allowed).toBe(true);
      } else {
        expect(data.allMissionsCompleted).toBe(true);
        expect(data.nextMissionId).toBeNull();
        expect(data.nextMissionUrl).toBeNull();
      }
    }

    const finalDash = await getDashboardData(store.student.id);
    expect(finalDash).not.toBeNull();
    expect(finalDash?.completedCount).toBe(5);
    expect(finalDash?.totalMissions).toBe(5);
    expect(finalDash?.percent).toBe(100);
    expect(finalDash?.missions.every((m) => m.status === 'completed')).toBe(
      true
    );
  });

  it('2. Lintasan Adaptasi Level Multi-Misi: EXPLORER -> BUILDER -> ARCHITECT -> ARCHITECT (clamp) -> BUILDER (support) -> BUILDER (deadband)', async () => {
    const missionScenarios: readonly {
      missionId: 1 | 2 | 3 | 4 | 5;
      metrics: {
        failed_eval_count: number;
        hint_count: number;
        chat_count: number;
        coding_attempts_count: number;
      };
      expectedPrev: ScaffoldingLevelCode;
      expectedNext: ScaffoldingLevelCode;
      expectedDirection: 'upgraded' | 'maintained' | 'supported';
    }[] = [
      {
        missionId: 1,
        metrics: {
          failed_eval_count: 0,
          hint_count: 1,
          chat_count: 0,
          coding_attempts_count: 1,
        },
        expectedPrev: 'EXPLORER',
        expectedNext: 'BUILDER',
        expectedDirection: 'upgraded',
      },
      {
        missionId: 2,
        metrics: {
          failed_eval_count: 1,
          hint_count: 1,
          chat_count: 1,
          coding_attempts_count: 2,
        },
        expectedPrev: 'BUILDER',
        expectedNext: 'ARCHITECT',
        expectedDirection: 'upgraded',
      },
      {
        missionId: 3,
        metrics: {
          failed_eval_count: 0,
          hint_count: 0,
          chat_count: 0,
          coding_attempts_count: 1,
        },
        expectedPrev: 'ARCHITECT',
        expectedNext: 'ARCHITECT',
        expectedDirection: 'maintained',
      },
      {
        missionId: 4,
        metrics: {
          failed_eval_count: 5,
          hint_count: 3,
          chat_count: 2,
          coding_attempts_count: 7,
        },
        expectedPrev: 'ARCHITECT',
        expectedNext: 'BUILDER',
        expectedDirection: 'supported',
      },
      {
        missionId: 5,
        metrics: {
          failed_eval_count: 2,
          hint_count: 2,
          chat_count: 2,
          coding_attempts_count: 3,
        },
        expectedPrev: 'BUILDER',
        expectedNext: 'BUILDER',
        expectedDirection: 'maintained',
      },
    ];

    for (const scenario of missionScenarios) {
      await passAllFourStages(store.student.id, scenario.missionId);
      const row = store.progress.find(
        (r) => r.mission_id === scenario.missionId
      )!;
      Object.assign(row, scenario.metrics);

      const { status, data } = await runCompleteRoute(
        store,
        scenario.missionId,
        `Refleksi metakognitif Misi ${scenario.missionId} untuk uji lintasan adaptasi level.`
      );

      expect(status).toBe(200);
      expect(data.adaptation.previousLevel).toBe(scenario.expectedPrev);
      expect(data.adaptation.nextLevel).toBe(scenario.expectedNext);
      expect(data.adaptation.direction).toBe(scenario.expectedDirection);
      expect(store.student.current_level).toBe(scenario.expectedNext);
    }

    // initial_level wajib tetap utuh untuk integritas dataset riset
    expect(store.student.initial_level).toBe('EXPLORER');
    expect(store.student.current_level).toBe('BUILDER');
    expect(store.levelHistory).toEqual(['BUILDER', 'ARCHITECT', 'BUILDER']);
  });

  it('3. Proteksi Anti-Bypass Lintas Misi: saat di Misi 3 tahap analysis, menolak Misi 3 evaluation/coding serta Misi 4 & 5', async () => {
    // Tuntaskan Misi 1 & Misi 2
    for (const id of [1, 2] as const) {
      await passAllFourStages(store.student.id, id);
      const res = await runCompleteRoute(
        store,
        id,
        `Refleksi selesai Misi ${id} untuk membuka misi berikutnya.`
      );
      expect(res.status).toBe(200);
    }

    // Pada Misi 3, siswa baru lulus Tahap 1 (logic) dan sedang berada di Tahap 2 (analysis)
    await markStagePassed(store.student.id, 3, 'logic');

    expect((await assertStageAccess(store.student.id, 3, 'logic')).allowed).toBe(
      true
    );
    expect(
      (await assertStageAccess(store.student.id, 3, 'analysis')).allowed
    ).toBe(true);

    const m3Eval = await assertStageAccess(store.student.id, 3, 'evaluation');
    expect(m3Eval.allowed).toBe(false);
    expect(m3Eval.redirectUrl).toBe('/missions/3/analysis?notice=stage-locked');

    const m3Coding = await assertStageAccess(store.student.id, 3, 'coding');
    expect(m3Coding.allowed).toBe(false);
    expect(m3Coding.redirectUrl).toBe('/missions/3/analysis?notice=stage-locked');

    const m4Logic = await assertStageAccess(store.student.id, 4, 'logic');
    expect(m4Logic.allowed).toBe(false);
    expect(m4Logic.redirectUrl).toBe('/dashboard?notice=mission-locked');

    const m5Coding = await assertStageAccess(store.student.id, 5, 'coding');
    expect(m5Coding.allowed).toBe(false);
    expect(m5Coding.redirectUrl).toBe('/dashboard?notice=mission-locked');
  });

  it('4. Idempotensi Penyelesaian Ulang: memanggil /complete pada Misi 1 saat siswa di Misi 4 tidak mengubah current_level maupun status Misi 2', async () => {
    // Tuntaskan Misi 1, 2, 3 dengan metrik mandiri hingga siswa berada di Misi 4 pada level ARCHITECT
    for (const id of [1, 2, 3] as const) {
      await passAllFourStages(store.student.id, id);
      const res = await runCompleteRoute(
        store,
        id,
        `Refleksi Misi ${id} yang selesai secara mandiri.`
      );
      expect(res.status).toBe(200);
    }

    expect(store.student.current_level).toBe('ARCHITECT');
    expect(store.progress[1]?.status).toBe('completed');
    expect(store.progress[3]?.status).toBe('active');
    const levelChangesBeforeReplay = store.levelHistory.length;
    const m1OriginalCompletedAt = store.progress[0]?.completed_at;

    // Panggil ulang /complete pada Misi 1
    const replay = await runCompleteRoute(
      store,
      1,
      'Refleksi Misi 1 yang selesai secara mandiri.'
    );

    expect(replay.status).toBe(200);
    expect(replay.data.alreadyCompleted).toBe(true);
    expect(replay.data.adaptation.previousLevel).toBe('ARCHITECT');
    expect(replay.data.adaptation.nextLevel).toBe('ARCHITECT');
    expect(replay.data.adaptation.direction).toBe('maintained');

    expect(store.student.current_level).toBe('ARCHITECT');
    expect(store.levelHistory).toHaveLength(levelChangesBeforeReplay);
    expect(store.progress[0]?.completed_at).toBe(m1OriginalCompletedAt);
    expect(store.progress[1]?.status).toBe('completed');
    expect(store.progress[3]?.status).toBe('active');
  });

  it('5. Zero-PII Audit pada Seluruh Prompt Builder di 5 Misi: NISN & email uji selalu disensor', () => {
    const TEST_NISN = '0099999999';
    const TEST_EMAIL = 'siswa@sekolah.sch.id';
    const taintedInput = `Jawaban oleh ${TEST_NISN} kontak ${TEST_EMAIL} untuk menyelesaikan misi.`;

    for (const mission of MISSIONS) {
      // 1. Auto-Hint Prompt (logic & coding)
      const hintLogic = buildAutoHintPrompt({
        mission,
        stage: 'logic',
        level: 'EXPLORER',
        currentInput: taintedInput,
      });
      const hintCoding = buildAutoHintPrompt({
        mission,
        stage: 'coding',
        level: 'ARCHITECT',
        currentInput: `# ${TEST_NISN} ${TEST_EMAIL}\ndef f(): pass`,
      });

      // 2. Mentor Chat Prompt (userMessage + currentDraft + history)
      const mentorChat = buildMentorChatPrompt({
        mission,
        stage: 'analysis',
        level: 'BUILDER',
        userMessage: `Halo, saya ${TEST_NISN} (${TEST_EMAIL}), apakah pseudocode ini benar?`,
        currentDraft: taintedInput,
        history: [
          {
            role: 'user',
            text: `Sebelumnya saya kirim ${TEST_NISN} dan ${TEST_EMAIL}`,
          },
          {
            role: 'model',
            text: 'Coba periksa syarat batasnya terlebih dahulu ya.',
          },
        ],
      });

      // 3. Rubric Evaluator Prompt (Tahap 1–3)
      const rubricPrompts = (['logic', 'analysis', 'evaluation'] as const).map(
        (stage) =>
          buildRubricEvaluationPrompt({
            mission,
            stage,
            level: 'BUILDER',
            answerText: taintedInput,
          })
      );

      // 4. Coding Feedback Prompt (code + stdout + stderr + testResults)
      const codingFeedback = buildCodingFeedbackPrompt({
        mission,
        level: 'EXPLORER',
        code: `# ${TEST_NISN} ${TEST_EMAIL}\nprint("${TEST_EMAIL}")`,
        stdout: `Output ${TEST_NISN} ${TEST_EMAIL}`,
        stderr: `Error dari ${TEST_EMAIL} milik ${TEST_NISN}`,
        errorType: 'AssertionError',
        allPassed: false,
        testResults: [
          {
            id: mission.stages.coding.testCases[0]!.id,
            label: mission.stages.coding.testCases[0]!.label,
            isEdgeCase: false,
            passed: false,
            message: `Gagal untuk ${TEST_NISN} / ${TEST_EMAIL}`,
          },
        ],
      });

      const allSerializedPayloads = [
        JSON.stringify(hintLogic),
        JSON.stringify(hintCoding),
        JSON.stringify(mentorChat),
        ...rubricPrompts.map((p) => JSON.stringify(p)),
        JSON.stringify(codingFeedback),
      ];

      for (const serialized of allSerializedPayloads) {
        expect(serialized).not.toContain(TEST_NISN);
        expect(serialized).not.toContain(TEST_EMAIL);
        expect(serialized).toContain('[NISN_DISENSOR]');
        expect(serialized).toContain('[EMAIL_DISENSOR]');
      }
    }
  });
});
