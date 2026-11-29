'use client';

import { Lightbulb, Loader2 } from 'lucide-react';

import { SafeMentorMarkdown } from '@/components/workspace/SafeMentorMarkdown';
import type { AutoHintStatus } from '@/components/workspace/useAutoHint';

export interface InlineHintBarProps {
  hint: string | null;
  source: 'ai' | 'fallback' | null;
  status: AutoHintStatus;
}

export function InlineHintBar({ hint, source, status }: InlineHintBarProps) {
  const statusLabel =
    status === 'loading'
      ? 'Menyiapkan pemantik...'
      : status === 'ready' && hint
        ? source === 'fallback'
          ? 'Pemantik terkurasi aktif'
          : 'Pemantik aktif'
        : 'Aktif otomatis setelah jeda 6 dtk';

  return (
    <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
          {status === 'loading' ? (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-[#D97706]"
              strokeWidth={2}
            />
          ) : (
            <Lightbulb
              className="h-3.5 w-3.5 text-[#D97706]"
              strokeWidth={2}
            />
          )}
          <span>AI Inline Hint</span>
        </div>

        <span className="font-mono text-[11px] font-medium text-[#64748B]">
          {statusLabel}
        </span>
      </div>

      {hint ? (
        <div className="mt-2 rounded-lg border border-amber-200/80 bg-[#FFFBEB] px-3 py-2">
          <SafeMentorMarkdown
            text={hint}
            className="space-y-1 not-italic font-sans text-xs leading-relaxed text-[#475569]"
          />
        </div>
      ) : (
        <p className="mt-1.5 not-italic font-sans text-xs leading-relaxed text-[#64748B]">
          {status === 'loading'
            ? 'Sedang membaca arah tulisanmu untuk menyiapkan satu pertanyaan pemantik...'
            : 'Mulai tuliskan penalaranmu (minimal 20 karakter). Pemantik singkat akan muncul otomatis jika kamu berhenti sejenak.'}
        </p>
      )}
    </div>
  );
}
