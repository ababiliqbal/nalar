'use client';

import { AlertCircle, CheckCircle2 } from 'lucide-react';

import { SafeMentorMarkdown } from '@/components/workspace/SafeMentorMarkdown';
import type { RubricEvaluationResult } from '@/lib/types/domain';

export interface EvaluationResultCardProps {
  evaluation: RubricEvaluationResult;
}

export function EvaluationResultCard({
  evaluation,
}: EvaluationResultCardProps) {
  const { is_passed, feedback_message, criteria_met, missing_points } =
    evaluation;

  return (
    <article
      className={`overflow-hidden rounded-2xl border bg-white ${
        is_passed ? 'border-[#16A34A]/35' : 'border-amber-200'
      }`}
    >
      {/* Header Status */}
      <div
        className={`flex items-center justify-between gap-2 border-b px-4 py-2.5 ${
          is_passed
            ? 'border-[#16A34A]/20 bg-[#16A34A]/5'
            : 'border-amber-200/80 bg-[#FFFBEB]'
        }`}
      >
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
          Hasil Evaluasi Rubrik
        </span>

        {is_passed ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#16A34A]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
            <span>Tahap Lulus — Siap Lanjut</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-bold text-[#D97706]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
            <span>Perlu Penyempurnaan</span>
          </span>
        )}
      </div>

      {/* Body */}
      <div className="space-y-3.5 p-4">
        <SafeMentorMarkdown text={feedback_message} />

        {criteria_met.length > 0 && (
          <div className="rounded-xl border border-[#16A34A]/20 bg-[#16A34A]/5 p-3">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#16A34A]">
              Poin yang Sudah Tepat
            </p>
            <ul className="space-y-1.5">
              {criteria_met.map((point, index) => (
                <li
                  key={`met-${index}`}
                  className="flex items-start gap-2 text-xs leading-relaxed text-[#0F172A]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A34A]"
                    strokeWidth={2.2}
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {missing_points.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-[#FFFBEB] p-3">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#D97706]">
              Poin yang Perlu Dilengkapi
            </p>
            <ul className="space-y-1.5">
              {missing_points.map((point, index) => (
                <li
                  key={`missing-${index}`}
                  className="flex items-start gap-2 text-xs leading-relaxed text-[#0F172A]"
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]"
                    strokeWidth={2.2}
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
