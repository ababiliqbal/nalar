'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Loader2,
  RefreshCw,
  Terminal,
  XCircle,
} from 'lucide-react';

import type {
  PyodideEngineStatus,
  PythonExecutionResult,
} from '@/lib/pyodide/types';
import type { PythonTestCase } from '@/lib/types/domain';

export interface CodingOutputPanelProps {
  engineStatus: PyodideEngineStatus;
  result: PythonExecutionResult | null;
  testCases: readonly PythonTestCase[];
  isRunning: boolean;
  isAnalyzing: boolean;
  onRetryEngine?: () => void;
}

function EngineStatusBadge({
  status,
  isRunning,
  onRetry,
}: {
  status: PyodideEngineStatus;
  isRunning: boolean;
  onRetry?: () => void;
}) {
  if (isRunning || status === 'running') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0F766E]/25 bg-[#F0FDFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
        <span>Menjalankan...</span>
      </span>
    );
  }

  if (status === 'ready') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#16A34A]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#16A34A]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
        <span>Pyodide Siap</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
          <AlertTriangle className="h-3 w-3" strokeWidth={2} />
          <span>Gagal Memuat Python</span>
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <RefreshCw className="h-3 w-3" strokeWidth={2} />
            <span>Coba Ulang</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706]">
      <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
      <span>Memuat Python...</span>
    </span>
  );
}

export function CodingOutputPanel({
  engineStatus,
  result,
  testCases,
  isRunning,
  isAnalyzing,
  onRetryEngine,
}: CodingOutputPanelProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  const passedCount = result
    ? result.testResults.filter((item) => item.passed).length
    : 0;
  const totalCount = result ? result.testResults.length : testCases.length;

  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      {/* Header Panel Output & Status Mesin */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
            <Terminal className="h-4 w-4 text-[#0F766E]" strokeWidth={2} />
            <span>Output Terminal &amp; Unit Test</span>
          </div>

          <EngineStatusBadge
            status={engineStatus}
            isRunning={isRunning}
            onRetry={onRetryEngine}
          />
        </div>

        <div className="flex items-center gap-2">
          {result && (
            <>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                  result.allPassed
                    ? 'border-[#16A34A]/30 bg-[#16A34A]/10 text-[#16A34A]'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {passedCount} / {totalCount} Test Lulus
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#64748B]">
                <Clock className="h-3 w-3" strokeWidth={2} />
                <span>{result.executionMs} ms</span>
              </span>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
            aria-label={
              isExpanded ? 'Lipat panel output' : 'Buka panel output'
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-semibold text-[#475569] transition-colors hover:bg-slate-50 hover:text-[#0F172A]"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="hidden sm:inline">Lipat</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="hidden sm:inline">Buka</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-4 p-4">
          {/* Blok Terminal Output Monospace */}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0F172A] text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-3.5 py-2">
              <span className="font-mono text-[11px] font-semibold tracking-wide text-slate-400">
                TERMINAL PYTHON
              </span>
              {result?.errorType && (
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10.5px] font-bold ${
                    result.timedOut
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {result.errorType}
                  {result.errorLine ? ` · Baris ${result.errorLine}` : ''}
                </span>
              )}
            </div>

            <div className="max-h-52 overflow-y-auto px-3.5 py-3 font-mono text-xs leading-relaxed">
              {isRunning ? (
                <div className="flex items-center gap-2 text-teal-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                  <span>Mengeksekusi kode Python di Pyodide Web Worker...</span>
                </div>
              ) : !result ? (
                <p className="text-slate-400">
                  Belum ada output. Klik{' '}
                  <span className="font-semibold text-slate-200">
                    Jalankan &amp; Uji Kode
                  </span>{' '}
                  atau tekan{' '}
                  <span className="font-semibold text-slate-200">
                    Ctrl + Enter
                  </span>{' '}
                  untuk menjalankan seluruh unit test.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {result.stdout.trim().length > 0 && (
                    <div>
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        stdout
                      </div>
                      <pre className="whitespace-pre-wrap break-words text-slate-100">
                        {result.stdout}
                      </pre>
                    </div>
                  )}

                  {(result.timedOut || result.errorType) && (
                    <div
                      className={`rounded-lg border px-3 py-2.5 ${
                        result.timedOut
                          ? 'border-amber-500/40 bg-amber-950/50 text-amber-200'
                          : 'border-red-500/40 bg-red-950/50 text-red-200'
                      }`}
                    >
                      <div className="font-semibold">
                        {result.errorType ?? 'RuntimeError'}
                        {result.errorLine ? ` (Baris ${result.errorLine})` : ''}
                      </div>
                      {result.errorMessage && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-[11.5px]">
                          {result.errorMessage}
                        </p>
                      )}
                      {result.stderr.trim().length > 0 &&
                        result.stderr.trim() !== result.errorMessage?.trim() && (
                          <pre className="mt-2 max-h-28 overflow-y-auto border-t border-white/10 pt-2 whitespace-pre-wrap break-words text-[11px] opacity-90">
                            {result.stderr}
                          </pre>
                        )}
                    </div>
                  )}

                  {!result.timedOut &&
                    !result.errorType &&
                    result.stdout.trim().length === 0 && (
                      <p className="text-emerald-300">
                        Eksekusi selesai tanpa error. Seluruh {totalCount} unit
                        test berhasil lulus!
                      </p>
                    )}
                </div>
              )}
            </div>
          </div>

          {isAnalyzing && (
            <div className="flex items-center gap-2 rounded-lg border border-[#0F766E]/20 bg-[#F0FDFA] px-3.5 py-2 text-xs font-medium text-[#0F766E]">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={2} />
              <span>
                Menyimpan hasil &amp; menyiapkan ulasan debugging dari AI
                Mentor...
              </span>
            </div>
          )}

          {/* Daftar Status Test Case */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                Daftar Unit Test ({totalCount} Kasus)
              </h3>
              {!result && (
                <span className="text-[11px] text-[#64748B]">
                  Menunggu eksekusi
                </span>
              )}
            </div>

            <ul className="space-y-2">
              {result
                ? result.testResults.map((tc) => (
                    <li
                      key={tc.id}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                        tc.passed
                          ? 'border-[#16A34A]/25 bg-[#F0FDF4]/70'
                          : 'border-red-200 bg-red-50/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          {tc.passed ? (
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]"
                              strokeWidth={2.2}
                            />
                          ) : (
                            <XCircle
                              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                              strokeWidth={2.2}
                            />
                          )}
                          <span
                            className={`font-semibold leading-snug ${
                              tc.passed ? 'text-[#0F172A]' : 'text-red-950'
                            }`}
                          >
                            {tc.label}
                          </span>
                        </div>

                        {tc.isEdgeCase && (
                          <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#D97706]">
                            Edge Case
                          </span>
                        )}
                      </div>

                      {!tc.passed && tc.errorMessage && (
                        <p className="mt-1.5 pl-6 font-mono text-[11px] leading-relaxed text-red-700 break-words">
                          {tc.errorMessage}
                        </p>
                      )}
                    </li>
                  ))
                : testCases.map((tc) => (
                    <li
                      key={tc.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]"
                    >
                      <div className="flex items-center gap-2">
                        <Circle
                          className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]"
                          strokeWidth={2}
                        />
                        <span className="font-medium text-[#0F172A]">
                          {tc.label}
                        </span>
                      </div>

                      {tc.isEdgeCase && (
                        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#D97706]">
                          Edge Case
                        </span>
                      )}
                    </li>
                  ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
