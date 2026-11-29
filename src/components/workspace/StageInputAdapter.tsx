'use client';

import { useState, type KeyboardEvent } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Check,
  CloudOff,
  Code2,
  Loader2,
  RotateCcw,
  Save,
} from 'lucide-react';

import { InlineHintBar } from '@/components/workspace/InlineHintBar';
import type { AutoHintStatus } from '@/components/workspace/useAutoHint';
import type { DraftSyncStatus } from '@/components/workspace/useDraftAutoSave';
import type { PublicMissionStagePayload } from '@/lib/missions/workspace-helpers';
import type {
  PyodideEngineStatus,
  PythonExecutionResult,
} from '@/lib/pyodide/types';

function PythonEditorSkeleton() {
  return (
    <div
      role="status"
      aria-label="Memuat editor Python"
      className="flex h-[320px] flex-col justify-between bg-[#1E293B] p-4 animate-pulse"
    >
      <div className="space-y-3">
        <div className="h-3.5 w-2/5 rounded bg-slate-700/80" />
        <div className="h-3.5 w-3/5 rounded bg-slate-700/60" />
        <div className="h-3.5 w-1/2 rounded bg-slate-700/60" />
        <div className="h-3.5 w-1/3 rounded bg-slate-700/50" />
      </div>
      <div className="font-mono text-xs text-slate-400">
        Menyiapkan editor Python CodeMirror 6...
      </div>
    </div>
  );
}

function CodingOutputSkeleton() {
  return (
    <div
      role="status"
      aria-label="Memuat panel output terminal"
      className="h-[220px] rounded-xl border border-[#E2E8F0] bg-white p-4 animate-pulse"
    >
      <div className="h-4 w-48 rounded bg-slate-200" />
      <div className="mt-3 h-24 rounded-xl bg-slate-900/15" />
      <div className="mt-3 h-8 rounded-lg bg-slate-100" />
    </div>
  );
}

const DynamicPythonCodeEditor = dynamic(
  () =>
    import('@/components/workspace/PythonCodeEditor').then(
      (mod) => mod.PythonCodeEditor
    ),
  {
    ssr: false,
    loading: () => <PythonEditorSkeleton />,
  }
);

const DynamicCodingOutputPanel = dynamic(
  () =>
    import('@/components/workspace/CodingOutputPanel').then(
      (mod) => mod.CodingOutputPanel
    ),
  {
    ssr: false,
    loading: () => <CodingOutputSkeleton />,
  }
);

export interface StageInputAdapterProps {
  payload: PublicMissionStagePayload;
  text: string;
  onChange: (nextValue: string) => void;
  onBlur: () => void;
  onCheckAnswer: () => void;
  onRunCode?: () => void;
  onResetStarterCode?: () => void;
  onRetryPyodide?: () => void;
  pyodideStatus?: PyodideEngineStatus;
  codingResult?: PythonExecutionResult | null;
  isRunningCode?: boolean;
  isAnalyzingCode?: boolean;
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
  coding: 'Tahap 4 — Implementasi Kode Python',
};

const GENERIC_FALLBACK_PLACEHOLDER: Record<
  Exclude<PublicMissionStagePayload['stage'], 'coding'>,
  string
> = {
  logic: 'Tuliskan penalaranmu dengan bahasa sehari-hari yang runtut di sini...',
  analysis: 'Tuliskan langkah pseudocode terstruktur di sini...',
  evaluation: 'Tuliskan hasil penelusuran kasus batas dan analisismu di sini...',
};

function SyncBadge({
  status,
  dark = false,
}: {
  status: DraftSyncStatus;
  dark?: boolean;
}) {
  if (status === 'saving') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
          dark ? 'text-slate-300' : 'text-[#475569]'
        }`}
      >
        <Loader2
          className={`h-3 w-3 animate-spin ${dark ? 'text-teal-300' : 'text-[#0F766E]'}`}
          strokeWidth={2}
        />
        <span>Menyimpan...</span>
      </span>
    );
  }

  if (status === 'saved') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
          dark ? 'text-emerald-300' : 'text-[#16A34A]'
        }`}
      >
        <Check className="h-3 w-3" strokeWidth={2.2} />
        <span>Tersimpan</span>
      </span>
    );
  }

  if (status === 'local') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
          dark ? 'text-amber-300' : 'text-[#D97706]'
        }`}
      >
        <Save className="h-3 w-3" strokeWidth={2} />
        <span>Tersimpan lokal</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
          dark ? 'text-red-300' : 'text-red-600'
        }`}
      >
        <CloudOff className="h-3 w-3" strokeWidth={2} />
        <span>Tersimpan lokal (gagal sinkron)</span>
      </span>
    );
  }

  return null;
}

function CompactPyodideIndicator({
  status,
  isRunning,
}: {
  status: PyodideEngineStatus;
  isRunning: boolean;
}) {
  if (isRunning || status === 'running') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/20 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-teal-200">
        <Loader2 className="h-2.5 w-2.5 animate-spin" strokeWidth={2} />
        <span>Menjalankan</span>
      </span>
    );
  }

  if (status === 'ready') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        <span>Pyodide Siap</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-red-300">
        <span>Pyodide Error</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-amber-200">
      <Loader2 className="h-2.5 w-2.5 animate-spin" strokeWidth={2} />
      <span>Memuat Python</span>
    </span>
  );
}

export function StageInputAdapter({
  payload,
  text,
  onChange,
  onBlur,
  onCheckAnswer,
  onRunCode,
  onResetStarterCode,
  onRetryPyodide,
  pyodideStatus = 'idle',
  codingResult = null,
  isRunningCode = false,
  isAnalyzingCode = false,
  syncStatus,
  hint,
  hintSource,
  hintStatus,
  disabled = false,
}: StageInputAdapterProps) {
  const { stage } = payload;
  const [confirmingReset, setConfirmingReset] = useState(false);

  const lineCount = text.length === 0 ? 0 : text.split('\n').length;
  const counterLabel =
    stage === 'analysis' || stage === 'coding'
      ? `${lineCount} baris`
      : `${text.length} karakter`;

  const hasStarterCode =
    typeof payload.starterCode === 'string' && payload.starterCode.length > 0;
  const canResetStarter =
    hasStarterCode &&
    Boolean(onResetStarterCode) &&
    text !== payload.starterCode &&
    !disabled;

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
        <div className="space-y-4">
          {/* Kartu Editor CodeMirror 6 */}
          <div className="overflow-hidden rounded-xl border border-slate-700 bg-[#1E293B] shadow-sm">
            {/* Toolbar Editor Gelap */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-[#0F172A] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
                  <Code2 className="h-4 w-4 text-teal-400" strokeWidth={2} />
                  <span>Editor Python 3</span>
                </div>
                <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  Tab = 4 spasi
                </span>
                <CompactPyodideIndicator
                  status={pyodideStatus}
                  isRunning={isRunningCode}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <SyncBadge status={syncStatus} dark />
                <span className="font-mono text-[11px] font-semibold text-slate-400">
                  {counterLabel}
                </span>

                {hasStarterCode && onResetStarterCode && (
                  confirmingReset ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/60 px-2 py-1 text-[11px]">
                      <span className="font-medium text-amber-200">
                        Reset kode?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingReset(false);
                          onResetStarterCode();
                        }}
                        className="cursor-pointer rounded bg-amber-500 px-1.5 py-0.5 font-bold text-slate-950 hover:bg-amber-400"
                      >
                        Ya
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(false)}
                        className="cursor-pointer rounded border border-slate-600 px-1.5 py-0.5 font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canResetStarter}
                      onClick={() => setConfirmingReset(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={2} />
                      <span>Reset Kode Awal</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Editor CodeMirror 6 (lazy-loaded khusus Tahap 4) */}
            <DynamicPythonCodeEditor
              value={text}
              onChange={onChange}
              onBlur={onBlur}
              onRunCode={onRunCode}
              errorLine={codingResult?.errorLine ?? null}
              disabled={disabled}
            />

            {/* AI Inline Hint Strip (6 detik Auto-Hint tetap aktif) */}
            <InlineHintBar
              hint={hint}
              source={hintSource}
              status={hintStatus}
            />
          </div>

          {/* Panel Output Terminal & Daftar Status Test Case (lazy-loaded khusus Tahap 4) */}
          <DynamicCodingOutputPanel
            engineStatus={pyodideStatus}
            result={codingResult}
            testCases={payload.testCases ?? []}
            isRunning={isRunningCode}
            isAnalyzing={isAnalyzingCode}
            onRetryEngine={onRetryPyodide}
          />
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
            placeholder={
              payload.inputPlaceholder ?? GENERIC_FALLBACK_PLACEHOLDER[stage]
            }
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
