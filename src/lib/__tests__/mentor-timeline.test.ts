import { describe, expect, it } from 'vitest';

import {
  mapInteractionLogsToTimeline,
  type InteractionLogInput,
} from '@/lib/missions/mentor-timeline';

describe('mentor-timeline.ts — Normalizer Riwayat Timeline AI Mentor', () => {
  it('menjaga urutan kronologis dan memetakan chat menjadi pasangan user + assistant serta evaluate menjadi item evaluation terstruktur', () => {
    const logsWithInternalColumns = [
      {
        id: 'log-2',
        student_id: 'secret-student-uuid',
        key_alias: 'key_1',
        model_used: 'gemini-2.5-flash',
        interaction_type: 'evaluate',
        input_text: 'Mamat pilih Jalur B karena hujan dan tidak banjir.',
        response_text: 'Penalaranmu sudah tepat dan runtut!',
        structured_result_json: {
          criteria_met: ['Menyebut batas 25 menit', 'Memilih Jalur B'],
          missing_points: [],
          feedback_message: 'Penalaranmu sudah tepat dan runtut!',
          is_passed: true,
        },
        created_at: '2026-11-28T10:05:00.000Z',
      },
      {
        id: 'log-1',
        student_id: 'secret-student-uuid',
        key_alias: 'key_0',
        model_used: 'gemini-2.5-flash',
        interaction_type: 'chat',
        input_text: 'Kenapa Jalur A tidak dipilih saat hujan?',
        response_text: 'Coba bandingkan waktu tempuh 45 menit dengan batas 25 menit.',
        structured_result_json: null,
        created_at: '2026-11-28T10:00:00.000Z',
      },
    ] as unknown as InteractionLogInput[];

    const timeline = mapInteractionLogsToTimeline(logsWithInternalColumns);

    expect(timeline).toHaveLength(3);
    expect(timeline[0]).toEqual({
      id: 'log-1:user',
      kind: 'user',
      text: 'Kenapa Jalur A tidak dipilih saat hujan?',
      createdAt: '2026-11-28T10:00:00.000Z',
    });
    expect(timeline[1]).toEqual({
      id: 'log-1:assistant',
      kind: 'assistant',
      text: 'Coba bandingkan waktu tempuh 45 menit dengan batas 25 menit.',
      createdAt: '2026-11-28T10:00:00.000Z',
    });
    expect(timeline[2]).toEqual({
      id: 'log-2:eval',
      kind: 'evaluation',
      evaluation: {
        criteria_met: ['Menyebut batas 25 menit', 'Memilih Jalur B'],
        missing_points: [],
        feedback_message: 'Penalaranmu sudah tepat dan runtut!',
        is_passed: true,
      },
      createdAt: '2026-11-28T10:05:00.000Z',
    });

    // Pastikan kolom sensitif/internal tidak terbawa ke objek UI klien
    const serialized = JSON.stringify(timeline);
    expect(serialized).not.toContain('student_id');
    expect(serialized).not.toContain('secret-student-uuid');
    expect(serialized).not.toContain('key_alias');
    expect(serialized).not.toContain('key_0');
    expect(serialized).not.toContain('model_used');
  });

  it('fallback aman ke item assistant jika structured_result_json pada baris evaluate tidak valid', () => {
    const timeline = mapInteractionLogsToTimeline([
      {
        id: 'log-broken',
        interaction_type: 'evaluate',
        input_text: 'Jawaban siswa',
        response_text: 'Coba periksa kembali syarat batasmu ya.',
        structured_result_json: { rusak: true },
        created_at: '2026-11-28T10:10:00.000Z',
      },
    ]);

    expect(timeline).toEqual([
      {
        id: 'log-broken:assistant',
        kind: 'assistant',
        text: 'Coba periksa kembali syarat batasmu ya.',
        createdAt: '2026-11-28T10:10:00.000Z',
      },
    ]);
  });
});
