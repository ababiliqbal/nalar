'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { LeftWorkspacePanel } from '@/components/workspace/LeftWorkspacePanel';
import {
  MissionWorkspaceShell,
  type WorkspaceTab,
} from '@/components/workspace/MissionWorkspaceShell';
import { PyodidePrefetcher } from '@/components/workspace/PyodidePrefetcher';
import { RightMentorPanel } from '@/components/workspace/RightMentorPanel';
import { useAutoHint } from '@/components/workspace/useAutoHint';
import { useDraftAutoSave } from '@/components/workspace/useDraftAutoSave';
import { createSseBufferParser } from '@/lib/ai/sse-parser';
import type { MentorTimelineItem } from '@/lib/missions/mentor-timeline';
import type {
  PublicMissionStagePayload,
  StagePassFlags,
} from '@/lib/missions/workspace-helpers';
import type {
  RubricEvaluationResult,
  ScaffoldingLevelCode,
} from '@/lib/types/domain';

export interface MissionWorkspaceCoordinatorProps {
  studentId: string;
  payload: PublicMissionStagePayload;
  progress: StagePassFlags;
  currentLevel: ScaffoldingLevelCode;
  initialDraft: string;
  initialDraftUpdatedAt: string | null;
  initialTimeline: MentorTimelineItem[];
  initialIsStagePassed: boolean;
  initialNextStageUrl: string | null;
  notice?: string;
}

interface EvaluateApiResponse extends RubricEvaluationResult {
  nextStageUrl?: string;
  error?: string;
}

interface ErrorApiResponse {
  error?: string;
}

function makeClientItemId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function MissionWorkspaceCoordinator({
  studentId,
  payload,
  progress: initialProgress,
  currentLevel,
  initialDraft,
  initialDraftUpdatedAt,
  initialTimeline,
  initialIsStagePassed,
  initialNextStageUrl,
  notice,
}: MissionWorkspaceCoordinatorProps) {
  const router = useRouter();

  const [timeline, setTimeline] =
    useState<MentorTimelineItem[]>(initialTimeline);
  const [chatInput, setChatInput] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [mentorError, setMentorError] = useState<string | null>(null);
  const [isStagePassed, setIsStagePassed] = useState(initialIsStagePassed);
  const [nextStageUrl, setNextStageUrl] = useState<string | null>(
    initialNextStageUrl
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('work');
  const [hasUnreadMentor, setHasUnreadMentor] = useState(false);

  const effectiveProgress: StagePassFlags = isStagePassed
    ? {
        ...initialProgress,
        [`${payload.stage}_passed`]: true,
      }
    : initialProgress;

  const activeTabRef = useRef<WorkspaceTab>('work');
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // Cleanup stream chat saat unmount atau ganti tahap
  useEffect(() => {
    return () => {
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }
    };
  }, []);

  const { text, setText, syncStatus, syncNow } = useDraftAutoSave({
    studentId,
    missionId: payload.missionId,
    stage: payload.stage,
    initialServerDraft: initialDraft,
    initialServerUpdatedAt: initialDraftUpdatedAt,
  });

  const {
    hint,
    source: hintSource,
    status: hintStatus,
  } = useAutoHint({
    missionId: payload.missionId,
    stage: payload.stage,
    text,
    enabled: payload.stage !== 'coding',
  });

  function handleTabChange(nextTab: WorkspaceTab) {
    setActiveTab(nextTab);
    if (nextTab === 'mentor') {
      setHasUnreadMentor(false);
    }
  }

  async function handleCheckAnswer() {
    const trimmedAnswer = text.trim();
    if (
      payload.stage === 'coding' ||
      trimmedAnswer.length < 5 ||
      isEvaluating ||
      isStreaming
    ) {
      return;
    }

    setIsEvaluating(true);
    setMentorError(null);
    setActiveTab('mentor');
    setHasUnreadMentor(false);

    try {
      await syncNow();

      const response = await fetch(
        `/api/missions/${payload.missionId}/${payload.stage}/evaluate`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ answerText: trimmedAnswer }),
        }
      );

      const data = (await response.json()) as Partial<EvaluateApiResponse>;

      if (!response.ok) {
        setMentorError(
          data.error ??
            'AI Mentor sedang antre sebentar, coba kirim ulang dalam 15 detik.'
        );
        return;
      }

      if (
        Array.isArray(data.criteria_met) &&
        Array.isArray(data.missing_points) &&
        typeof data.feedback_message === 'string' &&
        typeof data.is_passed === 'boolean'
      ) {
        const evaluationResult: RubricEvaluationResult = {
          criteria_met: data.criteria_met,
          missing_points: data.missing_points,
          feedback_message: data.feedback_message,
          is_passed: data.is_passed,
        };

        setTimeline((prev) => [
          ...prev,
          {
            id: makeClientItemId('eval'),
            kind: 'evaluation',
            evaluation: evaluationResult,
            createdAt: new Date().toISOString(),
          },
        ]);

        if (activeTabRef.current !== 'mentor') {
          setHasUnreadMentor(true);
        }

        if (evaluationResult.is_passed) {
          setIsStagePassed(true);
          if (typeof data.nextStageUrl === 'string') {
            setNextStageUrl(data.nextStageUrl);
          }

          router.refresh();
        }
      } else {
        setMentorError(
          'Respons evaluasi dari server tidak lengkap. Silakan coba lagi.'
        );
      }
    } catch {
      setMentorError(
        'Koneksi ke server terputus saat mengevaluasi jawaban. Drafmu tetap aman, silakan coba lagi.'
      );
    } finally {
      setIsEvaluating(false);
    }
  }

  async function handleSendChat() {
    const trimmedMessage = chatInput.trim();
    if (trimmedMessage.length === 0 || isStreaming || isEvaluating) {
      return;
    }

    const userItemId = makeClientItemId('user');
    const assistantItemId = makeClientItemId('assistant');
    const nowIso = new Date().toISOString();

    setMentorError(null);
    setChatInput('');
    setIsStreaming(true);

    setTimeline((prev) => [
      ...prev,
      {
        id: userItemId,
        kind: 'user',
        text: trimmedMessage,
        createdAt: nowIso,
      },
      {
        id: assistantItemId,
        kind: 'assistant',
        text: '',
        isStreaming: true,
        createdAt: nowIso,
      },
    ]);

    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          missionId: payload.missionId,
          stage: payload.stage,
          message: trimmedMessage,
          currentDraft: text,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let errorText =
          'AI Mentor sedang antre sebentar, coba kirim ulang dalam 15 detik.';
        try {
          const errJson = (await response.json()) as ErrorApiResponse;
          if (typeof errJson.error === 'string' && errJson.error.length > 0) {
            errorText = errJson.error;
          }
        } catch {
          // Gunakan pesan ramah default
        }

        // Hapus bubble optimistic kosong & kembalikan teks siswa agar tidak hilang
        setTimeline((prev) =>
          prev.filter(
            (item) => item.id !== userItemId && item.id !== assistantItemId
          )
        );
        setChatInput(trimmedMessage);
        setMentorError(errorText);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseBufferParser();

      const applyEvents = (events: ReturnType<typeof parser.push>) => {
        for (const event of events) {
          if (event.type === 'delta') {
            setTimeline((prev) =>
              prev.map((item) =>
                item.id === assistantItemId && item.kind === 'assistant'
                  ? { ...item, text: item.text + event.text }
                  : item
              )
            );
          } else if (event.type === 'error') {
            setMentorError(event.message);
          } else if (event.type === 'done') {
            setTimeline((prev) =>
              prev.map((item) =>
                item.id === assistantItemId && item.kind === 'assistant'
                  ? { ...item, isStreaming: false }
                  : item
              )
            );
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        const chunkText = decoder.decode(value, { stream: true });
        applyEvents(parser.push(chunkText));
      }

      const remainingDecoded = decoder.decode();
      if (remainingDecoded.length > 0) {
        applyEvents(parser.push(remainingDecoded));
      }
      applyEvents(parser.flush());

      setTimeline((prev) =>
        prev
          .map((item) =>
            item.id === assistantItemId && item.kind === 'assistant'
              ? { ...item, isStreaming: false }
              : item
          )
          .filter(
            (item) =>
              !(
                item.id === assistantItemId &&
                item.kind === 'assistant' &&
                item.text.trim().length === 0
              )
          )
      );

      if (activeTabRef.current !== 'mentor') {
        setHasUnreadMentor(true);
      }
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }

      setTimeline((prev) =>
        prev
          .map((item) =>
            item.id === assistantItemId && item.kind === 'assistant'
              ? { ...item, isStreaming: false }
              : item
          )
          .filter(
            (item) =>
              !(
                item.id === assistantItemId &&
                item.kind === 'assistant' &&
                item.text.trim().length === 0
              )
          )
      );
      setChatInput(trimmedMessage);
      setMentorError(
        'Koneksi ke AI Mentor terputus. Pesanmu tetap tersimpan di kotak ketik, silakan kirim ulang.'
      );
    } finally {
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
      }
      setIsStreaming(false);
    }
  }

  const leftPanel = (
    <LeftWorkspacePanel
      payload={payload}
      text={text}
      onChangeText={setText}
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
      isBusy={isStreaming}
      actionNote={
        payload.stage !== 'coding' && text.trim().length > 0 && text.trim().length < 5
          ? 'Tulis minimal 5 karakter sebelum menekan Cek Jawaban.'
          : null
      }
    />
  );

  const rightPanel = (
    <RightMentorPanel
      missionId={payload.missionId}
      stage={payload.stage}
      currentLevel={currentLevel}
      timeline={timeline}
      chatInput={chatInput}
      onChatInputChange={setChatInput}
      onSendChat={() => {
        void handleSendChat();
      }}
      isStreaming={isStreaming}
      isEvaluating={isEvaluating}
      errorMessage={mentorError}
      onDismissError={() => setMentorError(null)}
      isStagePassed={isStagePassed}
      nextStageUrl={nextStageUrl}
    />
  );

  return (
    <>
      <PyodidePrefetcher stage={payload.stage} />
      <MissionWorkspaceShell
        payload={payload}
        progress={effectiveProgress}
        currentLevel={currentLevel}
        notice={notice}
        hasUnreadMentor={hasUnreadMentor}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        leftPanel={leftPanel}
        rightPanel={rightPanel}
      />
    </>
  );
}
