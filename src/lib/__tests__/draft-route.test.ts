import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/services/auth.service', () => ({
  getSessionFromCookies: vi.fn(),
}));

vi.mock('@/lib/services/mission-gate.service', () => ({
  assertStageAccess: vi.fn(),
  saveStageDraft: vi.fn(),
}));

import { PUT as putDraft } from '@/app/api/missions/[missionId]/[stage]/draft/route';
import { getSessionFromCookies } from '@/lib/services/auth.service';
import {
  assertStageAccess,
  saveStageDraft,
} from '@/lib/services/mission-gate.service';

const MOCK_SESSION = {
  studentId: 'student-uuid-draft',
  currentLevel: 'EXPLORER' as const,
  pretestCompleted: true,
  iat: 1_700_000_000,
  exp: 1_700_604_800,
};

function putRequest(body: unknown): Request {
  return new Request('http://localhost/api/missions/1/logic/draft', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('PUT /api/missions/[missionId]/[stage]/draft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSessionFromCookies).mockResolvedValue(MOCK_SESSION);
    vi.mocked(assertStageAccess).mockResolvedValue({ allowed: true });
    vi.mocked(saveStageDraft).mockResolvedValue({
      savedAt: '2026-11-28T12:00:00.000Z',
    });
  });

  it('menolak permintaan tanpa sesi dengan HTTP 401', async () => {
    vi.mocked(getSessionFromCookies).mockResolvedValue(null);

    const res = await putDraft(putRequest({ contentText: 'Draf jawaban' }), {
      params: Promise.resolve({ missionId: '1', stage: 'logic' }),
    });

    expect(res.status).toBe(401);
    expect(saveStageDraft).not.toHaveBeenCalled();
  });

  it('menolak tahap terkunci dengan HTTP 403', async () => {
    vi.mocked(assertStageAccess).mockResolvedValue({
      allowed: false,
      redirectUrl: '/missions/1/logic?notice=stage-locked',
    });

    const res = await putDraft(putRequest({ contentText: 'Draf tahap terkunci' }), {
      params: Promise.resolve({ missionId: '1', stage: 'evaluation' }),
    });

    expect(res.status).toBe(403);
    expect(saveStageDraft).not.toHaveBeenCalled();
  });

  it('menolak parameter rute atau payload invalid dengan HTTP 400', async () => {
    const invalidParamsRes = await putDraft(
      putRequest({ contentText: 'Draf' }),
      {
        params: Promise.resolve({ missionId: '9', stage: 'logic' }),
      }
    );
    expect(invalidParamsRes.status).toBe(400);

    const invalidBodyRes = await putDraft(putRequest({ contentText: 12345 }), {
      params: Promise.resolve({ missionId: '1', stage: 'logic' }),
    });
    expect(invalidBodyRes.status).toBe(400);

    const tooLongRes = await putDraft(
      putRequest({ contentText: 'a'.repeat(10_001) }),
      {
        params: Promise.resolve({ missionId: '1', stage: 'logic' }),
      }
    );
    expect(tooLongRes.status).toBe(400);
    expect(saveStageDraft).not.toHaveBeenCalled();
  });

  it('menyimpan draf valid ke Supabase dan mengembalikan HTTP 200 dengan { savedAt }', async () => {
    const res = await putDraft(
      putRequest({
        contentText: 'Mamat memilih Jalur B karena hujan dan tidak banjir.',
      }),
      {
        params: Promise.resolve({ missionId: '1', stage: 'logic' }),
      }
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as { savedAt: string };
    expect(data).toEqual({ savedAt: '2026-11-28T12:00:00.000Z' });
    expect(saveStageDraft).toHaveBeenCalledWith(
      MOCK_SESSION.studentId,
      1,
      'logic',
      'Mamat memilih Jalur B karena hujan dan tidak banjir.'
    );
  });
});
