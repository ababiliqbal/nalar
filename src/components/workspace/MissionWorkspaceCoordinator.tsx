'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { LeftWorkspacePanel } from '@/components/workspace/LeftWorkspacePanel';
import {
  MissionWorkspaceShell,
  type WorkspaceTab,
} from '@/components/workspace/MissionWorkspaceShell';
import { PyodidePrefetcher } from '@/components/workspace/PyodidePrefetcher';
import type { MissionCompletionPayload } from '@/components/workspace/ReflectionCompletionCard';
import { RightMentorPanel } from '@/components/workspace/RightMentorPanel';
import { useAutoHint } from '@/components/workspace/useAutoHint';
import { useDraftAutoSave } from '@/components/workspace/useDraftAutoSave';
import { createSseBufferParser } from '@/lib/ai/sse-parser';
import type { MentorTimelineItem } from '@/lib/missions/mentor-timeline';
import type {
  PublicMissionStagePayload,
  StagePassFlags,
} from '@/lib/missions/workspace-helpers';
import { getPyodideRunner } from '@/lib/pyodide/pyodide-client';
import type {
  PyodideEngineStatus,
  PythonExecutionResult,
} from '@/lib/pyodide/types';
import type {
  MissionStatus,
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
  initialMissionStatus?: MissionStatus;
  initialReflectionText?: string;
  notice?: string;
}

interface CompleteMissionApiResponse extends MissionCompletionPayload {
  ok?: boolean;
  error?: string;
}

interface EvaluateApiResponse extends RubricEvaluationResult {
  nextStageUrl?: string;
  error?: string;
}

interface CodingSubmitApiResponse {
  allPassed: boolean;
  testsPassed: number;
  testsTotal: number;
  feedbackMessage: string;
  source: 'ai' | 'fallback';
  codingPassed: boolean;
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
  initialMissionStatus = 'active',
  initialReflectionText = '',
  notice,
}: MissionWorkspaceCoordinatorProps) {
  const router = useRouter();

  const [activeLevel, setActiveLevel] =
    useState<ScaffoldingLevelCode>(currentLevel);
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

  // State khusus Tahap 4 (Pyodide Web Worker, CodeMirror 6, & Refleksi Akhir Misi)
  const [pyodideStatus, setPyodideStatus] =
    useState<PyodideEngineStatus>('idle');
  const [codingResult, setCodingResult] =
    useState<PythonExecutionResult | null>(null);
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [isAnalyzingCode, setIsAnalyzingCode] = useState(false);
  const [missionStatus, setMissionStatus] =
    useState<MissionStatus>(initialMissionStatus);
  const [savedReflection, setSavedReflection] = useState<string>(
    initialReflectionText
  );
  const [completionResult, setCompletionResult] =
    useState<MissionCompletionPayload | null>(null);
  const [isCompletingMission, setIsCompletingMission] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);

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

  // Sinkronisasi status mesin Pyodide hanya pada Tahap 4 (Coding)
  useEffect(() => {
    if (payload.stage !== 'coding') {
      return undefined;
    }

    const runner = getPyodideRunner();
    const syncTimer = window.setTimeout(() => {
      setPyodideStatus(runner.getStatus());
    }, 0);
    const unsubscribe = runner.subscribeStatus((nextStatus) => {
      setPyodideStatus(nextStatus);
    });

    return () => {
      window.clearTimeout(syncTimer);
      unsubscribe();
    };
  }, [payload.stage]);

  // Cleanup stream chat saat unmount atau ganti tahap
  useEffect(() => {
    return () => {
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }
    };
  }, []);

  // Pada Tahap 4, inisialisasi dari starterCode jika draf server masih kosong
  const effectiveInitialDraft =
    payload.stage === 'coding' &&
    initialDraft.trim().length === 0 &&
    typeof payload.starterCode === 'string'
      ? payload.starterCode
      : initialDraft;

  const { text, setText, syncStatus, syncNow } = useDraftAutoSave({
    studentId,
    missionId: payload.missionId,
    stage: payload.stage,
    initialServerDraft: effectiveInitialDraft,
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
    enabled: !isRunningCode,
  });

  function handleTabChange(nextTab: WorkspaceTab) {
    setActiveTab(nextTab);
    if (nextTab === 'mentor') {
      setHasUnreadMentor(false);
    }
  }

  function handleResetStarterCode() {
    if (payload.stage !== 'coding' || typeof payload.starterCode !== 'string') {
      return;
    }
    setText(payload.starterCode);
    setCodingResult(null);
  }

  function handleRetryPyodide() {
    if (payload.stage !== 'coding') {
      return;
    }
    void getPyodideRunner().prefetch();
  }

  async function handleCompleteMission(reflectionText: string) {
    const trimmed = reflectionText.trim();
    if (
      payload.stage !== 'coding' ||
      !isStagePassed ||
      trimmed.length < 15 ||
      isCompletingMission
    ) {
      return;
    }

    setIsCompletingMission(true);
    setCompletionError(null);

    try {
      const response = await fetch(
        `/api/missions/${payload.missionId}/complete`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reflectionText: trimmed }),
        }
      );

      const data = (await response.json()) as Partial<CompleteMissionApiResponse>;

      if (!response.ok || !data.adaptation) {
        setCompletionError(
          data.error ??
            'Gagal menyimpan refleksi akhir misi. Silakan coba kirim ulang.'
        );
        return;
      }

      const resultPayload: MissionCompletionPayload = {
        alreadyCompleted: Boolean(data.alreadyCompleted),
        missionId: payload.missionId,
        nextMissionId:
          typeof data.nextMissionId === 'number' ? data.nextMissionId : null,
        nextMissionUrl:
          typeof data.nextMissionUrl === 'string' ? data.nextMissionUrl : null,
        allMissionsCompleted: Boolean(data.allMissionsCompleted),
        adaptation: data.adaptation,
      };

      setSavedReflection(trimmed);
      setMissionStatus('completed');
      setCompletionResult(resultPayload);
      setActiveLevel(resultPayload.adaptation.nextLevel);
      router.refresh();
    } catch {
      setCompletionError(
        'Koneksi ke server terputus saat menyelesaikan misi. Refleksimu tetap aman di kotak ketik, silakan coba lagi.'
      );
    } finally {
      setIsCompletingMission(false);
    }
  }

  async function handleRunCode() {
    if (
      payload.stage !== 'coding' ||
      text.trim().length === 0 ||
      isRunningCode ||
      isAnalyzingCode ||
      isStreaming
    ) {
      return;
    }

    setIsRunningCode(true);
    setMentorError(null);

    try {
      // 1. Pastikan draf kode tersimpan ke server terlebih dahulu
      await syncNow();

      // 2. Jalankan kode siswa di Pyodide Web Worker (isolasi + Watchdog 4 detik)
      const runner = getPyodideRunner();
      const executionResult = await runner.runCode(
        text,
        payload.testCases ?? []
      );

      // 3. Tampilkan hasil terminal & test case secara instan (< 100ms, tanpa menunggu AI)
      setCodingResult(executionResult);
      setIsRunningCode(false);
      setIsAnalyzingCode(true);

      // 4. Kirim hasil eksekusi ke server untuk validasi kontrak, logging, & umpan balik AI Mentor
      const response = await fetch(
        `/api/missions/${payload.missionId}/coding/submit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            code: text,
            stdout: executionResult.stdout,
            stderr: executionResult.stderr,
            errorType: executionResult.errorType,
            errorMessage: executionResult.errorMessage,
            errorLine: executionResult.errorLine,
            timedOut: executionResult.timedOut,
            executionMs: executionResult.executionMs,
            testResults: executionResult.testResults,
          }),
        }
      );

      const data = (await response.json()) as Partial<CodingSubmitApiResponse>;

      if (!response.ok) {
        setMentorError(
          data.error ??
            'Hasil pengujian sudah tampil di terminal, tetapi gagal tersinkron ke server. Coba jalankan ulang sebentar lagi.'
        );
        return;
      }

      // 5. Tambahkan umpan balik debugging ke timeline Panel Kanan
      if (
        typeof data.feedbackMessage === 'string' &&
        data.feedbackMessage.trim().length > 0
      ) {
        const feedbackText = data.feedbackMessage;
        setTimeline((prev) => [
          ...prev,
          {
            id: makeClientItemId('coding-feedback'),
            kind: 'assistant',
            text: feedbackText,
            badgeLabel: 'Umpan Balik Koding',
            createdAt: new Date().toISOString(),
          },
        ]);

        // Pada layar mobile, tampilkan titik notifikasi tanpa memaksa pindah tab
        if (activeTabRef.current !== 'mentor') {
          setHasUnreadMentor(true);
        }
      }

      // 6. Jika lulus 100%, tandai coding_passed & refresh stepper Tahap 4
      if (data.codingPassed === true) {
        setIsStagePassed(true);
        router.refresh();
      }
    } catch {
      setMentorError(
        'Koneksi ke server terputus saat menyimpan hasil pengujian kode. Kodemu tetap aman tersimpan lokal.'
      );
    } finally {
      setIsRunningCode(false);
      setIsAnalyzingCode(false);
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
    if (
      trimmedMessage.length === 0 ||
      isStreaming ||
      isEvaluating ||
      isAnalyzingCode
    ) {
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
      onRunCode={() => {
        void handleRunCode();
      }}
      onResetStarterCode={handleResetStarterCode}
      onRetryPyodide={handleRetryPyodide}
      pyodideStatus={pyodideStatus}
      codingResult={codingResult}
      isRunningCode={isRunningCode}
      isAnalyzingCode={isAnalyzingCode}
      syncStatus={syncStatus}
      hint={hint}
      hintSource={hintSource}
      hintStatus={hintStatus}
      isEvaluating={isEvaluating}
      isBusy={isStreaming}
      actionNote={
        payload.stage !== 'coding' &&
        text.trim().length > 0 &&
        text.trim().length < 5
          ? 'Tulis minimal 5 karakter sebelum menekan Cek Jawaban.'
          : null
      }
      showMobileReflectionBanner={payload.stage === 'coding' && isStagePassed}
      isMissionCompleted={missionStatus === 'completed'}
      onOpenMentorTab={() => handleTabChange('mentor')}
    />
  );

  const rightPanel = (
    <RightMentorPanel
      missionId={payload.missionId}
      stage={payload.stage}
      currentLevel={activeLevel}
      timeline={timeline}
      chatInput={chatInput}
      onChatInputChange={setChatInput}
      onSendChat={() => {
        void handleSendChat();
      }}
      isStreaming={isStreaming}
      isEvaluating={isEvaluating}
      isAnalyzingCode={isAnalyzingCode}
      errorMessage={mentorError}
      onDismissError={() => setMentorError(null)}
      isStagePassed={isStagePassed}
      nextStageUrl={nextStageUrl}
      missionStatus={missionStatus}
      reflectionQuestion={payload.reflectionQuestion}
      savedReflection={savedReflection}
      completionResult={completionResult}
      isCompletingMission={isCompletingMission}
      completionError={completionError}
      onSubmitReflection={(reflectionText) => {
        void handleCompleteMission(reflectionText);
      }}
    />
  );

  return (
    <>
      <PyodidePrefetcher stage={payload.stage} />
      <MissionWorkspaceShell
        payload={payload}
        progress={effectiveProgress}
        currentLevel={activeLevel}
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
