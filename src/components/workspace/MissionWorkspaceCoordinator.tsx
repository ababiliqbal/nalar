'use client';

import { useState } from 'react';
import { Bot, MessageSquare, Sparkles } from 'lucide-react';

import { LeftWorkspacePanel } from '@/components/workspace/LeftWorkspacePanel';
import { MissionWorkspaceShell } from '@/components/workspace/MissionWorkspaceShell';
import { useAutoHint } from '@/components/workspace/useAutoHint';
import { useDraftAutoSave } from '@/components/workspace/useDraftAutoSave';
import {
  STAGE_META,
  type PublicMissionStagePayload,
  type StagePassFlags,
} from '@/lib/missions/workspace-helpers';
import type { ScaffoldingLevelCode } from '@/lib/types/domain';

export interface MissionWorkspaceCoordinatorProps {
  studentId: string;
  payload: PublicMissionStagePayload;
  progress: StagePassFlags;
  currentLevel: ScaffoldingLevelCode;
  initialDraft: string;
  initialDraftUpdatedAt: string | null;
  recentHistoryCount: number;
  notice?: string;
}

export function MissionWorkspaceCoordinator({
  studentId,
  payload,
  progress,
  currentLevel,
  initialDraft,
  initialDraftUpdatedAt,
  recentHistoryCount,
  notice,
}: MissionWorkspaceCoordinatorProps) {
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [actionNote, setActionNote] = useState<string | null>(null);

  const { text, setText, syncStatus, syncNow } = useDraftAutoSave({
    studentId,
    missionId: payload.missionId,
    stage: payload.stage,
    initialServerDraft: initialDraft,
    initialServerUpdatedAt: initialDraftUpdatedAt,
  });

  const { hint, source: hintSource, status: hintStatus } = useAutoHint({
    missionId: payload.missionId,
    stage: payload.stage,
    text,
    enabled: payload.stage !== 'coding',
  });

  async function handleCheckAnswer() {
    if (isEvaluating || payload.stage === 'coding' || text.trim().length === 0) {
      return;
    }

    setIsEvaluating(true);
    setActionNote('Menyimpan draf terbaru ke server...');

    try {
      const synced = await syncNow();
      setActionNote(
        synced
          ? 'Draf tersimpan ke Supabase. Panel Kanan Evaluator AI Mentor akan disambungkan pada Sub-Task 3B.3.'
          : 'Draf tetap aman di penyimpanan lokal. Panel Kanan Evaluator AI Mentor akan disambungkan pada Sub-Task 3B.3.'
      );
    } finally {
      setIsEvaluating(false);
    }
  }

  const stageMeta = STAGE_META[payload.stage];

  const leftPanel = (
    <LeftWorkspacePanel
      payload={payload}
      text={text}
      onChangeText={(nextValue) => {
        setText(nextValue);
        if (actionNote) {
          setActionNote(null);
        }
      }}
      onBlurInput={() => {
        void syncNow();
      }}
      onCheckAnswer={() => {
        void handleCheckAnswer();
      }}
      syncStatus={syncStatus}
      hint={hint}
      hintSource={hintSource}
      hintStatus={hintStatus}
      isEvaluating={isEvaluating}
      actionNote={actionNote}
    />
  );

  const rightPanel = (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#E2E8F0] px-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#0F766E]/20 bg-[#F0FDFA] text-[#0F766E]">
            <Bot className="h-4 w-4" strokeWidth={2} />
          </div>
          <span className="text-sm font-bold text-[#0F172A]">
            AI Chat Mentor
          </span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#16A34A]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#16A34A]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
          <span>Aktif Membimbing</span>
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9] p-4 text-sm leading-relaxed text-[#0F172A]">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Mentor Nalar</span>
            </div>
            <p className="text-xs leading-relaxed text-[#475569] sm:text-sm">
              Halo! Aku siap membimbingmu di{' '}
              <strong className="font-semibold text-[#0F172A]">
                Misi {payload.missionId} · {stageMeta.label}
              </strong>
              . Panel chat SSE &amp; hasil evaluasi rubrik akan aktif penuh pada
              Sub-Task 3B.3.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
            <MessageSquare
              className="h-4 w-4 shrink-0 text-[#475569]"
              strokeWidth={2}
            />
            <span>
              Riwayat percakapan tahap ini di database: {recentHistoryCount}{' '}
              pesan.
            </span>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
        <p className="text-center text-xs text-[#64748B]">
          Input diskusi AI Mentor &amp; tombol lanjut tahap akan aktif di 3B.3.
        </p>
      </div>
    </div>
  );

  return (
    <MissionWorkspaceShell
      payload={payload}
      progress={progress}
      currentLevel={currentLevel}
      notice={notice}
      leftPanel={leftPanel}
      rightPanel={rightPanel}
    />
  );
}
