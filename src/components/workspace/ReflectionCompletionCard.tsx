'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  HeartHandshake,
  Loader2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

import { SCAFFOLDING_LEVELS } from '@/lib/constants/levels';
import type { MissionId } from '@/lib/missions/workspace-helpers';
import type { ScaffoldingLevelCode } from '@/lib/types/domain';

export interface MissionCompletionPayload {
  alreadyCompleted: boolean;
  missionId: MissionId;
  nextMissionId: number | null;
  nextMissionUrl: string | null;
  allMissionsCompleted: boolean;
  adaptation: {
    previousLevel: ScaffoldingLevelCode;
    nextLevel: ScaffoldingLevelCode;
    direction: 'upgraded' | 'maintained' | 'supported';
    reason: string;
    previousLabel: string;
    nextLabel: string;
  };
}

export interface ReflectionCompletionCardProps {
  missionId: MissionId;
  reflectionQuestion: string;
  currentLevel: ScaffoldingLevelCode;
  isCompleted: boolean;
  savedReflection: string;
  completionResult: MissionCompletionPayload | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitReflection: (reflectionText: string) => void;
}

const MIN_REFLECTION_CHARS = 15;
const MAX_REFLECTION_CHARS = 1500;

export function ReflectionCompletionCard({
  missionId,
  reflectionQuestion,
  currentLevel,
  isCompleted,
  savedReflection,
  completionResult,
  isSubmitting,
  errorMessage,
  onSubmitReflection,
}: ReflectionCompletionCardProps) {
  const [reflectionInput, setReflectionInput] = useState(savedReflection);

  const trimmedLength = reflectionInput.trim().length;
  const canSubmit = trimmedLength >= MIN_REFLECTION_CHARS && !isSubmitting;
  const showCompletedSummary = isCompleted || completionResult !== null;

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    onSubmitReflection(reflectionInput.trim());
  }

  if (showCompletedSummary) {
    const nextMissionId =
      completionResult?.nextMissionId ?? (missionId < 5 ? missionId + 1 : null);
    const nextMissionUrl =
      completionResult?.nextMissionUrl ??
      (nextMissionId ? `/missions/${nextMissionId}/logic` : null);
    const allMissionsCompleted =
      completionResult?.allMissionsCompleted ?? missionId === 5;

    const adaptation = completionResult?.adaptation ?? {
      previousLevel: currentLevel,
      nextLevel: currentLevel,
      direction: 'maintained' as const,
      reason: `Misi ini sudah selesai. Mode bimbingan AI Mentor aktifmu saat ini adalah ${SCAFFOLDING_LEVELS[currentLevel].label}.`,
      previousLabel: SCAFFOLDING_LEVELS[currentLevel].label,
      nextLabel: SCAFFOLDING_LEVELS[currentLevel].label,
    };

    const nextLevelConfig = SCAFFOLDING_LEVELS[adaptation.nextLevel];
    const displayedReflection =
      savedReflection.trim().length > 0
        ? savedReflection.trim()
        : reflectionInput.trim();

    const directionStyle =
      adaptation.direction === 'upgraded'
        ? {
            container: 'border-[#16A34A]/30 bg-[#F0FDF4]',
            badge: 'border-[#16A34A]/30 bg-white text-[#16A34A]',
            heading: 'Naik Tingkat Kemandirian',
            Icon: TrendingUp,
          }
        : adaptation.direction === 'supported'
          ? {
              container: 'border-amber-200 bg-[#FFFBEB]',
              badge: 'border-amber-200 bg-white text-[#D97706]',
              heading: 'Pendampingan Lebih Bertahap',
              Icon: HeartHandshake,
            }
          : {
              container: 'border-[#0F766E]/25 bg-[#F0FDFA]',
              badge: 'border-[#0F766E]/25 bg-white text-[#0F766E]',
              heading: 'Mode Bimbingan Stabil',
              Icon: ShieldCheck,
            };

    const DirectionIcon = directionStyle.Icon;

    return (
      <section
        aria-label="Ringkasan penyelesaian misi"
        className="space-y-3 rounded-2xl border border-[#16A34A]/30 bg-white p-4"
      >
        {/* Header Kelulusan Misi */}
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#16A34A]/25 bg-[#F0FDF4] text-[#16A34A]">
            {allMissionsCompleted ? (
              <Award className="h-5 w-5" strokeWidth={2} />
            ) : (
              <CheckCircle2 className="h-5 w-5" strokeWidth={2.2} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full border border-[#16A34A]/25 bg-[#F0FDF4] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#16A34A]">
              {allMissionsCompleted ? 'Seluruh Kurikulum Tuntas' : 'Misi Selesai'}
            </span>
            <h3 className="mt-1 text-sm font-extrabold text-[#0F172A]">
              {allMissionsCompleted
                ? 'Selamat! Seluruh 5 Misi KKA Tuntas!'
                : `Misi ${missionId} Tuntas!`}
            </h3>
          </div>
        </div>

        {/* Kartu Penyesuaian Mode AI Mentor */}
        <div
          className={`rounded-xl border p-3.5 ${directionStyle.container}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
              <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" strokeWidth={2} />
              <span>Penyesuaian Mode AI Mentor</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${directionStyle.badge}`}
            >
              <DirectionIcon className="h-3 w-3" strokeWidth={2} />
              <span>{directionStyle.heading}</span>
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <span className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[#475569]">
              {adaptation.previousLabel}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={2} />
            <span
              className={`rounded-lg border px-2.5 py-1 ${nextLevelConfig.badge.className}`}
            >
              {adaptation.nextLabel}
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[#334155]">
            {adaptation.reason}
          </p>
        </div>

        {/* Ringkasan Refleksi Tersimpan */}
        {displayedReflection.length > 0 && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
              Catatan Refleksimu
            </div>
            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#0F172A]">
              {displayedReflection}
            </p>
          </div>
        )}

        {/* Tombol Navigasi Akhir */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!allMissionsCompleted && nextMissionUrl && nextMissionId ? (
            <>
              <Link
                href={nextMissionUrl}
                className="group inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#115E59] sm:text-sm"
              >
                <span>Lanjut ke Misi {nextMissionId}</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={2}
                />
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] sm:text-sm"
              >
                <Compass className="h-4 w-4 text-[#0F766E]" strokeWidth={2} />
                <span>Kembali ke Peta Belajar</span>
              </Link>
            </>
          ) : (
            <Link
              href="/dashboard"
              className="group inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#15803D] sm:text-sm"
            >
              <Award className="h-4 w-4" strokeWidth={2} />
              <span>Lihat Pencapaian di Peta Belajar</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                strokeWidth={2}
              />
            </Link>
          )}
        </div>
      </section>
    );
  }

  // Mode 1: Formulir Refleksi Metakognitif 30 Detik
  return (
    <form
      onSubmit={handleFormSubmit}
      className="space-y-3 rounded-2xl border border-[#16A34A]/35 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-bold text-[#16A34A]">
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>Semua Test Lulus! Refleksi Singkat (30 Detik)</span>
        </span>
      </div>

      <p className="text-xs font-semibold leading-relaxed text-[#0F172A] sm:text-[13px]">
        {reflectionQuestion}
      </p>

      <div>
        <textarea
          rows={3}
          minLength={MIN_REFLECTION_CHARS}
          maxLength={MAX_REFLECTION_CHARS}
          value={reflectionInput}
          onChange={(event) => setReflectionInput(event.target.value)}
          disabled={isSubmitting}
          placeholder="Ceritakan singkat celah logika atau bug yang paling menantang dan bagaimana kamu memperbaikinya..."
          aria-label="Tulis refleksi singkat akhir misi"
          className="block w-full resize-none rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#16A34A]/15 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
        />

        <div className="mt-1.5 flex items-center justify-between text-[11px]">
          <span
            className={`font-mono font-semibold ${
              trimmedLength >= MIN_REFLECTION_CHARS
                ? 'text-[#16A34A]'
                : 'text-[#64748B]'
            }`}
          >
            {trimmedLength} / min {MIN_REFLECTION_CHARS} karakter
          </span>
          <span className="text-[#64748B]">
            Tersimpan sebagai catatan belajarmu
          </span>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span>{errorMessage}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#15803D] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 sm:text-sm"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
            <span>Menyelesaikan Misi...</span>
          </>
        ) : (
          <>
            <CheckCircle2 className="h-4 w-4" strokeWidth={2.2} />
            <span>
              {missionId === 5
                ? 'Selesaikan Misi Terakhir'
                : 'Selesaikan Misi & Buka Misi Berikutnya'}
            </span>
          </>
        )}
      </button>
    </form>
  );
}
