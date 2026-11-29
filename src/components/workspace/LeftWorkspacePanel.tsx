'use client';

import { CheckCircle2, Loader2, Play } from 'lucide-react';

import { CaseCard } from '@/components/workspace/CaseCard';
import { StageInputAdapter } from '@/components/workspace/StageInputAdapter';
import type { AutoHintStatus } from '@/components/workspace/useAutoHint';
import type { DraftSyncStatus } from '@/components/workspace/useDraftAutoSave';
import type { PublicMissionStagePayload } from '@/lib/missions/workspace-helpers';
import type {
  PyodideEngineStatus,
  PythonExecutionResult,
} from '@/lib/pyodide/types';

export interface LeftWorkspacePanelProps {
  payload: PublicMissionStagePayload;
  text: string;
  onChangeText: (nextValue: string) => void;
  onBlurInput: () => void;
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
  isEvaluating: boolean;
  isBusy?: boolean;
  actionNote?: string | null;
}

export function LeftWorkspacePanel({
  payload,
  text,
  onChangeText,
  onBlurInput,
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
  isEvaluating,
  isBusy = false,
  actionNote,
}: LeftWorkspacePanelProps) {
  const isCodingStage = payload.stage === 'coding';
  const lockedForCoding = isRunningCode || isAnalyzingCode || isBusy;
  const lockedForAi = isEvaluating || isBusy;

  const canCheckAnswer =
    !isCodingStage && !lockedForAi && text.trim().length >= 5;
  const canRunCode =
    isCodingStage &&
    !lockedForCoding &&
    Boolean(onRunCode) &&
    text.trim().length > 0;

  return (
    <div className="flex flex-1 flex-col lg:h-full lg:overflow-hidden">
      {/* Scrollable Work Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto w-full max-w-3xl space-y-4">
          <CaseCard
            missionId={payload.missionId}
            title={payload.title}
            kkaTopic={payload.kkaTopic}
            caseNarrative={payload.caseNarrative}
          />

          <StageInputAdapter
            payload={payload}
            text={text}
            onChange={onChangeText}
            onBlur={onBlurInput}
            onCheckAnswer={onCheckAnswer}
            onRunCode={onRunCode}
            onResetStarterCode={onResetStarterCode}
            onRetryPyodide={onRetryPyodide}
            pyodideStatus={pyodideStatus}
            codingResult={codingResult}
            isRunningCode={isRunningCode}
            isAnalyzingCode={isAnalyzingCode}
            syncStatus={syncStatus}
            hint={hint}
            hintSource={hintSource}
            hintStatus={hintStatus}
            disabled={isCodingStage ? isRunningCode : lockedForAi}
          />
        </div>
      </div>

      {/* Fixed Bottom Action Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-5 py-3.5 sm:px-6">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#475569]">
          {actionNote ? (
            <span className="font-medium text-[#0F766E]">{actionNote}</span>
          ) : isCodingStage ? (
            <>
              Tekan{' '}
              <kbd className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#0F172A]">
                Ctrl + Enter
              </kbd>{' '}
              untuk menjalankan &amp; menguji kode Python lebih cepat.
            </>
          ) : (
            <>
              Tekan{' '}
              <kbd className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#0F172A]">
                Ctrl + Enter
              </kbd>{' '}
              untuk mengecek jawaban lebih cepat.
            </>
          )}
        </p>

        {isCodingStage ? (
          <button
            type="button"
            onClick={onRunCode}
            disabled={!canRunCode}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#115E59] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {isRunningCode ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                <span>Menjalankan Python...</span>
              </>
            ) : isAnalyzingCode ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                <span>Menganalisis hasil...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" strokeWidth={2} />
                <span>Jalankan &amp; Uji Kode</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onCheckAnswer}
            disabled={!canCheckAnswer}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#115E59] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {isEvaluating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                <span>Memproses...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
                <span>Cek Jawaban</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
