'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Code2,
  Loader2,
  Lock,
  Send,
  Sparkles,
  X,
} from 'lucide-react';

import { EvaluationResultCard } from '@/components/workspace/EvaluationResultCard';
import {
  ReflectionCompletionCard,
  type MissionCompletionPayload,
} from '@/components/workspace/ReflectionCompletionCard';
import { SafeMentorMarkdown } from '@/components/workspace/SafeMentorMarkdown';
import { SCAFFOLDING_LEVELS } from '@/lib/constants/levels';
import type { MentorTimelineItem } from '@/lib/missions/mentor-timeline';
import { STAGE_META } from '@/lib/missions/workspace-helpers';
import type {
  MissionStage,
  MissionStatus,
  ScaffoldingLevelCode,
} from '@/lib/types/domain';

export interface RightMentorPanelProps {
  missionId: 1 | 2 | 3 | 4 | 5;
  stage: MissionStage;
  currentLevel: ScaffoldingLevelCode;
  timeline: readonly MentorTimelineItem[];
  chatInput: string;
  onChatInputChange: (nextValue: string) => void;
  onSendChat: () => void;
  isStreaming: boolean;
  isEvaluating: boolean;
  isAnalyzingCode?: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  isStagePassed: boolean;
  nextStageUrl: string | null;
  missionStatus?: MissionStatus;
  reflectionQuestion?: string;
  savedReflection?: string;
  completionResult?: MissionCompletionPayload | null;
  isCompletingMission?: boolean;
  completionError?: string | null;
  onSubmitReflection?: (reflectionText: string) => void;
}

const WELCOME_BY_LEVEL: Record<ScaffoldingLevelCode, string> = {
  EXPLORER:
    'Aku akan membimbingmu pelan-pelan langkah demi langkah dengan analogi sederhana. Kalau ada bagian yang membingungkan, langsung tanyakan saja di bawah ya!',
  BUILDER:
    'Aku siap berdiskusi lewat pertanyaan pemantik terarah supaya kamu bisa merangkai pola algoritmamu sendiri. Tulis pertanyaanmu kapan saja jika buntu!',
  ARCHITECT:
    'Tantang asumsi algoritmamu di sini—tanyakan tentang kasus ekstrem (edge case) atau efisiensi langkah kapan saja sebelum menekan Cek Jawaban.',
};

export function RightMentorPanel({
  missionId,
  stage,
  currentLevel,
  timeline,
  chatInput,
  onChatInputChange,
  onSendChat,
  isStreaming,
  isEvaluating,
  isAnalyzingCode = false,
  errorMessage,
  onDismissError,
  isStagePassed,
  nextStageUrl,
  missionStatus = 'active',
  reflectionQuestion = '',
  savedReflection = '',
  completionResult = null,
  isCompletingMission = false,
  completionError = null,
  onSubmitReflection,
}: RightMentorPanelProps) {
  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const prevItemCountRef = useRef<number>(timeline.length);

  const stageMeta = STAGE_META[stage];
  const levelConfig = SCAFFOLDING_LEVELS[currentLevel];
  const isBusy = isStreaming || isEvaluating || isAnalyzingCode;
  const canSend = !isBusy && chatInput.trim().length > 0;
  const isCodingStage = stage === 'coding';

  function handleFeedScroll() {
    const container = feedContainerRef.current;
    if (!container) {
      return;
    }
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 96;
  }

  // Auto-scroll halus saat pesan baru masuk atau chunk streaming bertambah (jika user dekat bawah)
  const lastItem = timeline[timeline.length - 1];
  const lastStreamingTextLength =
    lastItem?.kind === 'assistant' ? lastItem.text.length : 0;

  useEffect(() => {
    const countIncreased = timeline.length > prevItemCountRef.current;
    prevItemCountRef.current = timeline.length;

    if (countIncreased || isNearBottomRef.current) {
      feedEndRef.current?.scrollIntoView({
        behavior: countIncreased ? 'smooth' : 'auto',
        block: 'end',
      });
    }
  }, [timeline.length, lastStreamingTextLength, isEvaluating]);

  function handleChatKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        onSendChat();
      }
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-white lg:h-full lg:overflow-hidden">
      {/* Fixed Header 52px */}
      <div className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#0F766E]/20 bg-[#F0FDFA] text-[#0F766E]">
            <Bot className="h-4 w-4" strokeWidth={2} />
          </div>
          <span className="text-sm font-bold text-[#0F172A]">
            AI Chat Mentor
          </span>
        </div>

        {isEvaluating ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706]">
            <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
            <span>Mengevaluasi jawaban...</span>
          </span>
        ) : isAnalyzingCode ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706]">
            <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
            <span>Menganalisis hasil kode...</span>
          </span>
        ) : isStreaming ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0F766E]/25 bg-[#F0FDFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
            <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
            <span>Sedang mengetik...</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#16A34A]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#16A34A]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
            <span>Aktif Membimbing</span>
          </span>
        )}
      </div>

      {/* Scrollable Chat & Evaluation Feed */}
      <div
        ref={feedContainerRef}
        onScroll={handleFeedScroll}
        className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
      >
        {timeline.length === 0 ? (
          <div className="rounded-2xl rounded-tl-sm border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              <span>
                Mentor Nalar · {levelConfig.label}
              </span>
            </div>
            <p className="text-[13.5px] leading-relaxed text-[#0F172A]">
              Halo! Kamu sedang mengerjakan{' '}
              <strong className="font-semibold">
                Misi {missionId} ({stageMeta.label})
              </strong>
              . {WELCOME_BY_LEVEL[currentLevel]}
            </p>
          </div>
        ) : (
          timeline.map((item) => {
            if (item.kind === 'user') {
              return (
                <div key={item.id} className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-[#0F766E] px-4 py-2.5 text-[13.5px] leading-relaxed text-white">
                    {item.text}
                  </div>
                </div>
              );
            }

            if (item.kind === 'evaluation') {
              return (
                <EvaluationResultCard
                  key={item.id}
                  evaluation={item.evaluation}
                />
              );
            }

            const isCodingFeedbackCard = Boolean(item.badgeLabel);

            return (
              <div key={item.id} className="flex justify-start">
                <div
                  className={`max-w-[90%] rounded-2xl rounded-tl-sm border px-4 py-3 text-[#0F172A] ${
                    isCodingFeedbackCard
                      ? 'border-[#0F766E]/25 bg-[#F0FDFA]/65'
                      : 'border-[#E2E8F0] bg-[#F8FAFC]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E]">
                    {isCodingFeedbackCard ? (
                      <>
                        <Code2 className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>{item.badgeLabel}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3 w-3" strokeWidth={2} />
                        <span>AI Mentor</span>
                      </>
                    )}
                  </div>
                  {item.text.length > 0 ? (
                    <SafeMentorMarkdown text={item.text} />
                  ) : item.isStreaming ? (
                    <span className="text-xs italic text-[#64748B]">
                      Menyusun pertanyaan pemantik...
                    </span>
                  ) : null}
                  {item.isStreaming && (
                    <span
                      aria-hidden="true"
                      className="animate-nalar-caret ml-1 inline-block h-3.5 w-1.5 align-middle bg-[#0F766E]"
                    />
                  )}
                </div>
              </div>
            );
          })
        )}

        {isEvaluating && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-[#FFFBEB] px-4 py-3 text-xs font-medium text-[#D97706]">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" strokeWidth={2} />
            <span>
              Sedang memeriksa jawabanmu terhadap rubrik {stageMeta.shortLabel}
              ...
            </span>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* Dismissible Inline Error Banner (HTTP 503 / Network Error) */}
      {errorMessage && (
        <div
          role="alert"
          className="mx-3.5 mb-2 flex items-start justify-between gap-2.5 rounded-xl border border-amber-200 bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#D97706]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={2}
            />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Tutup pesan error"
            className="cursor-pointer rounded-md p-0.5 text-[#D97706] hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Chat Input Area */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) {
            onSendChat();
          }
        }}
        className="shrink-0 border-t border-[#E2E8F0] bg-white p-3.5"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            maxLength={2000}
            value={chatInput}
            onChange={(event) => onChatInputChange(event.target.value)}
            onKeyDown={handleChatKeyDown}
            disabled={isBusy}
            placeholder="Tanya AI Mentor kalau ada langkah yang membingungkan... (Enter untuk kirim)"
            aria-label="Tulis pesan untuk AI Chat Mentor"
            className="max-h-28 min-h-[44px] flex-1 resize-none rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm leading-snug text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/15 disabled:cursor-not-allowed disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={!canSend}
            aria-label="Kirim pesan ke AI Mentor"
            className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
            ) : (
              <Send className="h-4 w-4" strokeWidth={2} />
            )}
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </div>
      </form>

      {/* Stage Gate Footer Bar (Tahap 1–3) & Kartu Refleksi/Penyelesaian Tahap 4 */}
      {isCodingStage ? (
        isStagePassed && onSubmitReflection ? (
          <div className="max-h-[58%] shrink-0 overflow-y-auto border-t border-[#16A34A]/25 bg-[#F0FDF4]/60 p-3.5 sm:p-4">
            <ReflectionCompletionCard
              missionId={missionId}
              reflectionQuestion={reflectionQuestion}
              currentLevel={currentLevel}
              isCompleted={missionStatus === 'completed'}
              savedReflection={savedReflection}
              completionResult={completionResult}
              isSubmitting={isCompletingMission}
              errorMessage={completionError}
              onSubmitReflection={onSubmitReflection}
            />
          </div>
        ) : (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
            {isStagePassed ? (
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#15803D]">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#16A34A]"
                  strokeWidth={2.2}
                />
                <span>Semua test lulus! Siap mengisi refleksi akhir misi</span>
              </p>
            ) : (
              <p className="inline-flex items-center gap-2 text-xs font-medium text-[#475569]">
                <Lock
                  className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                  strokeWidth={2}
                />
                <span>
                  Luluskan seluruh unit test untuk membuka refleksi akhir misi
                </span>
              </p>
            )}
          </div>
        )
      ) : (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
          <p className="text-xs font-medium text-[#475569]">
            {isStagePassed
              ? 'Tahap terbuka — siap lanjut'
              : 'Lulus evaluasi untuk membuka tahap berikutnya'}
          </p>

          {isStagePassed && nextStageUrl ? (
            <Link
              href={nextStageUrl}
              className="group inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-bold text-white transition-all duration-150 hover:bg-[#15803D] sm:text-sm"
            >
              <span>Lanjut ke Tahap Berikutnya</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                strokeWidth={2}
              />
            </Link>
          ) : (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 sm:text-sm"
            >
              <Lock className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Lanjut ke Tahap Berikutnya</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
