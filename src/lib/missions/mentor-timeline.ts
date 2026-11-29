import type { RubricEvaluationResult } from '@/lib/types/domain';

export type MentorTimelineItem =
  | { id: string; kind: 'user'; text: string; createdAt: string }
  | {
      id: string;
      kind: 'assistant';
      text: string;
      isStreaming?: boolean;
      badgeLabel?: string;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'evaluation';
      evaluation: RubricEvaluationResult;
      createdAt: string;
    };

export interface InteractionLogInput {
  id: string;
  interaction_type: string;
  input_text: string;
  response_text: string;
  structured_result_json?: unknown;
  created_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function extractValidRubricEvaluation(
  raw: unknown
): RubricEvaluationResult | null {
  if (!isRecord(raw)) {
    return null;
  }

  if (
    !isStringArray(raw.criteria_met) ||
    !isStringArray(raw.missing_points) ||
    typeof raw.feedback_message !== 'string' ||
    raw.feedback_message.trim().length === 0 ||
    typeof raw.is_passed !== 'boolean'
  ) {
    return null;
  }

  return {
    criteria_met: [...raw.criteria_met],
    missing_points: [...raw.missing_points],
    feedback_message: raw.feedback_message,
    is_passed: raw.is_passed,
  };
}

/**
 * Mengonversi baris log `ai_interaction_logs` tahap aktif menjadi timeline UI aman
 * dalam urutan kronologis lama -> baru tanpa membawa kolom internal/sensitif.
 */
export function mapInteractionLogsToTimeline(
  logs: readonly InteractionLogInput[]
): MentorTimelineItem[] {
  const orderedLogs = [...logs].sort((a, b) => {
    const timeA = Date.parse(a.created_at);
    const timeB = Date.parse(b.created_at);
    if (Number.isNaN(timeA) || Number.isNaN(timeB)) {
      return 0;
    }
    return timeA - timeB;
  });

  const timeline: MentorTimelineItem[] = [];

  for (const row of orderedLogs) {
    const createdAt = row.created_at;

    if (row.interaction_type === 'chat') {
      if (row.input_text.trim().length > 0) {
        timeline.push({
          id: `${row.id}:user`,
          kind: 'user',
          text: row.input_text,
          createdAt,
        });
      }
      if (row.response_text.trim().length > 0) {
        timeline.push({
          id: `${row.id}:assistant`,
          kind: 'assistant',
          text: row.response_text,
          createdAt,
        });
      }
      continue;
    }

    if (row.interaction_type === 'evaluate') {
      const parsedEval = extractValidRubricEvaluation(
        row.structured_result_json
      );
      if (parsedEval !== null) {
        timeline.push({
          id: `${row.id}:eval`,
          kind: 'evaluation',
          evaluation: parsedEval,
          createdAt,
        });
      } else if (row.response_text.trim().length > 0) {
        timeline.push({
          id: `${row.id}:assistant`,
          kind: 'assistant',
          text: row.response_text,
          createdAt,
        });
      }
      continue;
    }

    if (
      row.interaction_type === 'coding_feedback' &&
      row.response_text.trim().length > 0
    ) {
      timeline.push({
        id: `${row.id}:coding_feedback`,
        kind: 'assistant',
        text: row.response_text,
        badgeLabel: 'Umpan Balik Koding',
        createdAt,
      });
    }
  }

  return timeline;
}
