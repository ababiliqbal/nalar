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
import { getSupabaseAdmin } from '@/lib/db/supabase-admin';
import {
  SESSION_COOKIE_NAME,
  getSessionFromCookies,
  signSessionToken,
} from '@/lib/services/auth.service';
import type { ScaffoldingLevelCode } from '@/lib/types/domain';

interface MockProgressRow {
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

interface MockDbState {
  student: {
    id: string;
    initial_level: ScaffoldingLevelCode;
    current_level: ScaffoldingLevelCode;
  };
  progress: MockProgressRow[];
  updatedMissionIds: number[];
  studentLevelUpdates: ScaffoldingLevelCode[];
}

function createInitialDbState(
  overrides?: Partial<MockDbState['student']>
): MockDbState {
  const studentId = overrides?.id ?? 'student-uuid-complete';
  return {
    student: {
      id: studentId,
      initial_level: overrides?.initial_level ?? 'EXPLORER',
      current_level: overrides?.current_level ?? 'EXPLORER',
    },
    progress: [1, 2, 3, 4, 5].map((missionId) => ({
      student_id: studentId,
      mission_id: missionId,
      status: missionId === 1 ? 'active' : 'locked',
      current_stage: missionId === 1 ? 'coding' : 'logic',
      logic_passed: missionId === 1,
      analysis_passed: missionId === 1,
      evaluation_passed: missionId === 1,
      coding_passed: missionId === 1,
      reflection_text: null,
      failed_eval_count: 0,
      hint_count: 1,
      chat_count: 0,
      coding_attempts_count: 1,
      started_at: missionId === 1 ? '2026-11-29T01:00:00.000Z' : null,
      completed_at: null,
    })),
    updatedMissionIds: [],
    studentLevelUpdates: [],
  };
}

function createMockSupabase(state: MockDbState) {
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
                const matched = state.progress
                  .filter((row) =>
                    Object.entries(filters).every(
                      ([k, v]) =>
                        (row as unknown as Record<string, unknown>)[k] === v
                    )
                  )
                  .sort((a, b) => a.mission_id - b.mission_id)
                  .map((row) => ({ ...row }));
                return { data: matched as unknown as T, error: null };
              },
            };
            return chain;
          },
          update(patch: Record<string, unknown>) {
            const filters: Record<string, unknown> = {};
            const apply = async () => {
              for (const row of state.progress) {
                const isMatch = Object.entries(filters).every(
                  ([k, v]) =>
                    (row as unknown as Record<string, unknown>)[k] === v
                );
                if (isMatch) {
                  Object.assign(row, patch);
                  state.updatedMissionIds.push(row.mission_id);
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
                if (filters.id === state.student.id) {
                  return {
                    data: {
                      current_level: state.student.current_level,
                      initial_level: state.student.initial_level,
                    } as unknown as T,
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
                filters.id === state.student.id &&
                typeof patch.current_level === 'string'
              ) {
                state.student.current_level =
                  patch.current_level as ScaffoldingLevelCode;
                state.studentLevelUpdates.push(state.student.current_level);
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

      throw new Error(`Unexpected table mock: ${table}`);
    },
  };
}

function makeCompleteRequest(missionId: string, body: unknown): Request {
  return new Request(`http://localhost/api/missions/${missionId}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/missions/[missionId]/complete & completeMissionWithReflection', () => {
  let dbState: MockDbState;

  beforeEach(() => {
    vi.clearAllMocks();
    dbState = createInitialDbState();
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      createMockSupabase(dbState) as unknown as ReturnType<
        typeof getSupabaseAdmin
      >
    );
    vi.mocked(getSessionFromCookies).mockResolvedValue({
      studentId: dbState.student.id,
      currentLevel: 'EXPLORER',
      pretestCompleted: true,
      iat: 1_700_000_000,
      exp: 1_700_604_800,
    });
    vi.mocked(signSessionToken).mockResolvedValue('signed-new-jwt-token');
  });

  it('1. menolak tanpa sesi (401) dan menolak missionId tidak valid (400 untuk 0 atau 6)', async () => {
    vi.mocked(getSessionFromCookies).mockResolvedValueOnce(null);

    const unauthRes = await postCompleteMission(
      makeCompleteRequest('1', {
        reflectionText:
          'Saya belajar mengecek kondisi banjir sebelum memilih jalur alternatif.',
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );
    expect(unauthRes.status).toBe(401);

    const badZeroRes = await postCompleteMission(
      makeCompleteRequest('0', {
        reflectionText:
          'Saya belajar mengecek kondisi banjir sebelum memilih jalur alternatif.',
      }),
      { params: Promise.resolve({ missionId: '0' }) }
    );
    expect(badZeroRes.status).toBe(400);

    const badSixRes = await postCompleteMission(
      makeCompleteRequest('6', {
        reflectionText:
          'Saya belajar mengecek kondisi banjir sebelum memilih jalur alternatif.',
      }),
      { params: Promise.resolve({ missionId: '6' }) }
    );
    expect(badSixRes.status).toBe(400);
  });

  it('2. menolak reflectionText terlalu pendek (< 15 karakter) dengan HTTP 400', async () => {
    const res = await postCompleteMission(
      makeCompleteRequest('1', { reflectionText: 'Terlalu pendek' }), // 14 karakter
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(400);
    expect(dbState.progress[0]?.status).toBe('active');
    expect(dbState.progress[1]?.status).toBe('locked');
  });

  it('3. menolak jika coding_passed === false (400) — misi tidak selesai dan Misi 2 tetap terkunci', async () => {
    dbState.progress[0]!.coding_passed = false;

    const res = await postCompleteMission(
      makeCompleteRequest('1', {
        reflectionText:
          'Saya sudah mencoba menulis if-elif-else tetapi belum lulus seluruh unit test.',
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(400);
    const data = (await res.json()) as { error: string; code: string };
    expect(data.code).toBe('CODING_NOT_PASSED');
    expect(dbState.progress[0]?.status).toBe('active');
    expect(dbState.progress[1]?.status).toBe('locked');
    expect(signSessionToken).not.toHaveBeenCalled();
  });

  it('4. sukses pertama kali di Misi 1: menandai Misi 1 completed, membuka Misi 2 active, menaikkan level EXPLORER -> BUILDER, dan memperbarui cookie sesi', async () => {
    const reflection =
      'Bagian tersulit adalah menangani kasus ekstrem saat hujan, banjir, dan tidak ada uang tol secara bersamaan.';

    const res = await postCompleteMission(
      makeCompleteRequest('1', { reflectionText: reflection }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      alreadyCompleted: boolean;
      missionId: number;
      nextMissionId: number | null;
      nextMissionUrl: string | null;
      allMissionsCompleted: boolean;
      adaptation: {
        previousLevel: string;
        nextLevel: string;
        direction: string;
        previousLabel: string;
        nextLabel: string;
      };
    };

    expect(data).toMatchObject({
      ok: true,
      alreadyCompleted: false,
      missionId: 1,
      nextMissionId: 2,
      nextMissionUrl: '/missions/2/logic',
      allMissionsCompleted: false,
      adaptation: {
        previousLevel: 'EXPLORER',
        nextLevel: 'BUILDER',
        direction: 'upgraded',
        previousLabel: 'Level 1: Explorer',
        nextLabel: 'Level 2: Builder',
      },
    });

    // Verifikasi mutasi DB
    expect(dbState.progress[0]?.status).toBe('completed');
    expect(dbState.progress[0]?.reflection_text).toBe(reflection);
    expect(dbState.progress[0]?.completed_at).not.toBeNull();
    expect(dbState.progress[1]?.status).toBe('active');
    expect(dbState.progress[1]?.current_stage).toBe('logic');
    expect(dbState.student.current_level).toBe('BUILDER');
    expect(dbState.student.initial_level).toBe('EXPLORER');

    // Verifikasi sinkronisasi cookie sesi HttpOnly
    expect(signSessionToken).toHaveBeenCalledWith({
      studentId: dbState.student.id,
      currentLevel: 'BUILDER',
      pretestCompleted: true,
    });
    const setCookieHeader = res.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=signed-new-jwt-token`);
    expect(setCookieHeader.toLowerCase()).toContain('httponly');
  });

  it('5. Idempotensi: memanggil ulang /complete pada Misi 1 yang sudah completed TIDAK mengadaptasi level ulang dan TIDAK menimpa status Misi 2', async () => {
    const originalCompletedAt = '2026-11-29T01:30:00.000Z';
    dbState.student.current_level = 'BUILDER';
    dbState.progress[0]!.status = 'completed';
    dbState.progress[0]!.completed_at = originalCompletedAt;
    dbState.progress[0]!.reflection_text = 'Refleksi awal yang sudah tersimpan sebelumnya.';
    // Misalkan Misi 2 sudah maju jauh ke tahap evaluation
    dbState.progress[1]!.status = 'active';
    dbState.progress[1]!.current_stage = 'evaluation';
    dbState.progress[1]!.logic_passed = true;
    dbState.progress[1]!.analysis_passed = true;

    vi.mocked(getSessionFromCookies).mockResolvedValueOnce({
      studentId: dbState.student.id,
      currentLevel: 'BUILDER',
      pretestCompleted: true,
      iat: 1_700_000_000,
      exp: 1_700_604_800,
    });

    const res = await postCompleteMission(
      makeCompleteRequest('1', {
        reflectionText: 'Refleksi awal yang sudah tersimpan sebelumnya.',
      }),
      { params: Promise.resolve({ missionId: '1' }) }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      alreadyCompleted: boolean;
      adaptation: {
        previousLevel: string;
        nextLevel: string;
        direction: string;
      };
    };

    expect(data.alreadyCompleted).toBe(true);
    expect(data.adaptation.previousLevel).toBe('BUILDER');
    expect(data.adaptation.nextLevel).toBe('BUILDER');
    expect(data.adaptation.direction).toBe('maintained');

    // Level siswa tidak boleh di-update ulang, completed_at utuh, Misi 2 tidak tereset ke logic
    expect(dbState.studentLevelUpdates).toHaveLength(0);
    expect(dbState.progress[0]?.completed_at).toBe(originalCompletedAt);
    expect(dbState.progress[1]?.status).toBe('active');
    expect(dbState.progress[1]?.current_stage).toBe('evaluation');
    expect(signSessionToken).not.toHaveBeenCalled();
  });

  it('6. Kasus Batas Misi 5: mengembalikan nextMissionId: null, nextMissionUrl: null, allMissionsCompleted: true tanpa menyentuh Misi 6', async () => {
    dbState.student.current_level = 'ARCHITECT';
    for (let i = 0; i < 4; i += 1) {
      dbState.progress[i]!.status = 'completed';
      dbState.progress[i]!.logic_passed = true;
      dbState.progress[i]!.analysis_passed = true;
      dbState.progress[i]!.evaluation_passed = true;
      dbState.progress[i]!.coding_passed = true;
      dbState.progress[i]!.completed_at = '2026-11-29T01:00:00.000Z';
    }
    dbState.progress[4]!.status = 'active';
    dbState.progress[4]!.current_stage = 'coding';
    dbState.progress[4]!.logic_passed = true;
    dbState.progress[4]!.analysis_passed = true;
    dbState.progress[4]!.evaluation_passed = true;
    dbState.progress[4]!.coding_passed = true;
    dbState.progress[4]!.failed_eval_count = 0;
    dbState.progress[4]!.hint_count = 0;
    dbState.progress[4]!.chat_count = 1;
    dbState.progress[4]!.coding_attempts_count = 1;

    vi.mocked(getSessionFromCookies).mockResolvedValueOnce({
      studentId: dbState.student.id,
      currentLevel: 'ARCHITECT',
      pretestCompleted: true,
      iat: 1_700_000_000,
      exp: 1_700_604_800,
    });

    const res = await postCompleteMission(
      makeCompleteRequest('5', {
        reflectionText:
          'Menemukan bug urutan diskon bertingkat mengajarkan pentingnya menguji batas nilai.',
      }),
      { params: Promise.resolve({ missionId: '5' }) }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      alreadyCompleted: boolean;
      missionId: number;
      nextMissionId: number | null;
      nextMissionUrl: string | null;
      allMissionsCompleted: boolean;
      adaptation: {
        previousLevel: string;
        nextLevel: string;
        direction: string;
      };
    };

    expect(data).toMatchObject({
      ok: true,
      alreadyCompleted: false,
      missionId: 5,
      nextMissionId: null,
      nextMissionUrl: null,
      allMissionsCompleted: true,
      adaptation: {
        previousLevel: 'ARCHITECT',
        nextLevel: 'ARCHITECT',
        direction: 'maintained',
      },
    });
    expect(dbState.progress[4]?.status).toBe('completed');
    expect(dbState.updatedMissionIds).toEqual([5]);
    expect(dbState.updatedMissionIds).not.toContain(6);
  });
});
