'use client';

import type { KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CloudOff,
  FileCode2,
  Loader2,
  Save,
} from 'lucide-react';

import { InlineHintBar } from '@/components/workspace/InlineHintBar';
import type { AutoHintStatus } from '@/components/workspace/useAutoHint';
import type { DraftSyncStatus } from '@/components/workspace/useDraftAutoSave';
import type { PublicMissionStagePayload } from '@/lib/missions/workspace-helpers';

export interface StageInputAdapterProps {
  payload: PublicMissionStagePayload;
  text: string;
  onChange: (nextValue: string) => void;
  onBlur: () => void;
  onCheckAnswer: () => void;
  syncStatus: DraftSyncStatus;
  hint: string | null;
  hintSource: 'ai' | 'fallback' | null;
  hintStatus: AutoHintStatus;
  disabled?: boolean;
}

const STAGE_HEADING: Record<PublicMissionStagePayload['stage'], string> = {
  logic: 'Tahap 1 — Penalaran Logika',
  analysis: 'Tahap 2 — Analisis & Pseudocode',
  evaluation: 'Tahap 3 — Evaluasi Celah Logika (Edge Case)',
  coding: 'Tahap 4 — Implementasi Python',
};

const STAGE_PLACEHOLDER: Record<
  Exclude<PublicMissionStagePayload['stage'], 'coding'>,
  string
> = {
  logic:
    'Jelaskan langkah berpikir dan alasanmu dengan bahasa sehari-hari yang runtut di sini...',
  analysis: [
    'INPUT ...',
    'IF kondisi_utama THEN',
    '    OUTPUT ...',
    'ELSE',
    '    OUTPUT ...',
  ].join('\n'),
  evaluation:
    'Telusuri skenario kasus ekstrem di atas menggunakan algoritmamu dan jelaskan apa yang terjadi...',
};

function SyncBadge({ status }: { status: DraftSyncStatus }) {
  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#475569]">
        <Loader2 className="h-3 w-3 animate-spin text-[#0F766E]" strokeWidth={2} />
        <span>Menyimpan...</span>
      </span>
    );
  }

  if (status === 'saved') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#16A34A]">
        <Check className="h-3 w-3" strokeWidth={2.2} />
        <span>Tersimpan</span>
      </span>
    );
  }

  if (status === 'local') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#D97706]">
        <Save className="h-3 w-3" strokeWidth={2} />
        <span>Tersimpan lokal</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-red-600">
        <CloudOff className="h-3 w-3" strokeWidth={2} />
        <span>Tersimpan lokal (gagal sinkron)</span>
      </span>
    );
  }

  return null;
}

export function StageInputAdapter({
  payload,
  text,
  onChange,
  onBlur,
  onCheckAnswer,
  syncStatus,
  hint,
  hintSource,
  hintStatus,
  disabled = false,
}: StageInputAdapterProps) {
  const { stage } = payload;

  const lineCount = text.length === 0 ? 0 : text.split('\n').length;
  const counterLabel =
    stage === 'analysis' ? `${lineCount} baris` : `${text.length} karakter`;

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Pintasan Ctrl+Enter / Cmd+Enter -> Cek Jawaban
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!disabled && text.trim().length > 0) {
        onCheckAnswer();
      }
      return;
    }

    // Tahap 2 (Analysis): Tab menyisipkan tepat 4 spasi pada posisi kursor
    if (stage === 'analysis' && event.key === 'Tab') {
      event.preventDefault();
      const target = event.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextValue = `${text.slice(0, start)}    ${text.slice(end)}`;
      onChange(nextValue);

      window.requestAnimationFrame(() => {
        target.selectionStart = start + 4;
        target.selectionEnd = start + 4;
      });
    }
  }

  return (
    <section className="space-y-4">
      {/* Prompt Instruksi Tahap */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
        <h2 className="text-sm font-bold text-[#0F172A] sm:text-[15px]">
          {STAGE_HEADING[stage]}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
          {payload.stagePrompt}
        </p>

        {/* Sorotan Skenario Edge Case khusus Tahap 3 */}
        {stage === 'evaluation' && payload.edgeCaseScenario && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D97706]">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>Skenario Kasus Ekstrem (Edge Case)</span>
            </div>
            <p className="text-xs leading-relaxed text-amber-950 sm:text-sm">
              {payload.edgeCaseScenario}
            </p>
          </div>
        )}
      </div>

      {/* Area Input Utama */}
      {stage === 'coding' ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-6 text-center">
          <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-[#0F766E]/20 bg-[#F0FDFA] text-[#0F766E]">
            <FileCode2 className="h-5 w-5" strokeWidth={2} />
          </div>
          <p className="text-sm font-semibold text-[#0F172A]">
            Editor Python CodeMirror 6 &amp; Pyodide Runner akan dipasang pada
            tahap 3C.
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Tahap 1–3 sudah siap digunakan dengan auto-save dan AI Inline Hint.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white focus-within:border-[#0F766E] focus-within:ring-2 focus-within:ring-[#0F766E]/15">
          {/* Header Kotak Input */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <label
                htmlFor="nalar-stage-input"
                className="text-xs font-bold text-[#0F172A]"
              >
                {stage === 'analysis' ? 'Editor Pseudocode' : 'Lembar Jawaban'}
              </label>
              {stage === 'analysis' && (
                <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#64748B]">
                  Tab = 4 spasi
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <SyncBadge status={syncStatus} />
              <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                {counterLabel}
              </span>
            </div>
          </div>

          {/* Textarea */}
          <textarea
            id="nalar-stage-input"
            rows={stage === 'analysis' ? 11 : 8}
            value={text}
            onChange={(event) => onChange(event.target.value)}
            onBlur={onBlur}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            spellCheck={stage !== 'analysis'}
            placeholder={STAGE_PLACEHOLDER[stage]}
            className={`block w-full resize-y bg-white px-4 py-3.5 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50 ${
              stage === 'analysis' ? 'font-mono text-[13px]' : 'font-sans'
            }`}
          />

          {/* AI Inline Hint Strip */}
          <InlineHintBar
            hint={hint}
            source={hintSource}
            status={hintStatus}
          />
        </div>
      )}
    </section>
  );
}
