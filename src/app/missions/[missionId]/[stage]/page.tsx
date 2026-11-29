import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { MissionWorkspaceCoordinator } from '@/components/workspace/MissionWorkspaceCoordinator';
import { getMissionById } from '@/lib/missions';
import { mapInteractionLogsToTimeline } from '@/lib/missions/mentor-timeline';
import {
  STAGE_ORDER,
  buildPublicStagePayload,
  parseMissionRouteParams,
} from '@/lib/missions/workspace-helpers';
import { getSessionFromCookies } from '@/lib/services/auth.service';
import {
  assertStageAccess,
  getStageDraft,
  getStudentGateProfile,
} from '@/lib/services/mission-gate.service';
import { getStageInteractionLogsForTimeline } from '@/lib/services/telemetry.service';

export const metadata: Metadata = {
  title: 'Ruang Kerja Misi — Nalar',
  description:
    'Ruang kerja interaktif 4 tahap (Logic, Analysis, Evaluation, Coding) dengan bimbingan AI Mentor adaptif Nalar.',
};

interface MissionStagePageProps {
  params: Promise<{ missionId: string; stage: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}

function WorkspaceLoadingShell() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] lg:h-screen lg:overflow-hidden">
      <header className="flex h-[68px] shrink-0 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
        <div className="h-5 w-48 animate-pulse rounded-md bg-slate-200" />
        <div className="hidden gap-3 md:flex">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-4 w-20 animate-pulse rounded bg-slate-200"
            />
          ))}
        </div>
        <div className="h-7 w-28 animate-pulse rounded-full bg-slate-200" />
      </header>
      <div className="flex flex-1 flex-col lg:flex-row">
        <div className="w-full space-y-4 border-r border-[#E2E8F0] p-6 lg:w-[55%]">
          <div className="h-28 w-full animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
          <div className="h-44 w-full animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />
        </div>
        <div className="hidden w-[45%] flex-col bg-white p-6 lg:flex">
          <div className="h-10 w-44 animate-pulse rounded-lg bg-slate-200" />
          <div className="mt-4 flex-1 animate-pulse rounded-2xl bg-[#F8FAFC]" />
        </div>
      </div>
    </div>
  );
}

async function MissionWorkspaceLoader({
  params,
  searchParams,
}: MissionStagePageProps) {
  // 1. Validasi parameter rute ketat
  const { missionId: rawMissionId, stage: rawStage } = await params;
  const parsed = parseMissionRouteParams(rawMissionId, rawStage);
  if (!parsed) {
    redirect('/dashboard');
  }

  // 2. Verifikasi sesi HttpOnly cookie
  const session = await getSessionFromCookies();
  if (!session) {
    redirect('/');
  }

  // 3. Verifikasi profil & kelulusan pretest dari Supabase
  const studentProfile = await getStudentGateProfile(session.studentId);
  if (!studentProfile) {
    redirect('/');
  }
  if (!studentProfile.pretestCompleted) {
    redirect('/pretest');
  }

  // 4. Otorisasi stage & mission gating ketat di server
  const access = await assertStageAccess(
    session.studentId,
    parsed.missionId,
    parsed.stage
  );
  if (!access.allowed || !access.progress) {
    redirect(access.redirectUrl ?? '/dashboard');
  }

  const mission = getMissionById(parsed.missionId);
  if (!mission) {
    redirect('/dashboard');
  }

  // Proyeksi DTO publik aman (tanpa rubricCriteria & staticHints)
  const payload = buildPublicStagePayload(mission, parsed.stage);

  const [initialDraftRecord, rawTimelineLogs, resolvedSearchParams] =
    await Promise.all([
      getStageDraft(session.studentId, parsed.missionId, parsed.stage),
      getStageInteractionLogsForTimeline(
        session.studentId,
        parsed.missionId,
        parsed.stage,
        20
      ),
      searchParams,
    ]);

  const initialTimeline = mapInteractionLogsToTimeline(rawTimelineLogs);

  const stagePassedMap = {
    logic: access.progress.logic_passed,
    analysis: access.progress.analysis_passed,
    evaluation: access.progress.evaluation_passed,
    coding: access.progress.coding_passed,
  };

  const initialIsStagePassed = stagePassedMap[parsed.stage];
  const stageIndex = STAGE_ORDER.indexOf(parsed.stage);
  const nextStage =
    stageIndex >= 0 && stageIndex < STAGE_ORDER.length - 1
      ? STAGE_ORDER[stageIndex + 1]
      : null;
  const initialNextStageUrl = nextStage
    ? `/missions/${parsed.missionId}/${nextStage}`
    : null;

  const rawNotice = resolvedSearchParams.notice;
  const notice = Array.isArray(rawNotice) ? rawNotice[0] : rawNotice;

  return (
    <MissionWorkspaceCoordinator
      studentId={session.studentId}
      payload={payload}
      progress={{
        logic_passed: access.progress.logic_passed,
        analysis_passed: access.progress.analysis_passed,
        evaluation_passed: access.progress.evaluation_passed,
        coding_passed: access.progress.coding_passed,
      }}
      currentLevel={studentProfile.currentLevel}
      initialDraft={initialDraftRecord.contentText}
      initialDraftUpdatedAt={initialDraftRecord.updatedAt}
      initialTimeline={initialTimeline}
      initialIsStagePassed={initialIsStagePassed}
      initialNextStageUrl={initialNextStageUrl}
      initialMissionStatus={access.progress.status}
      initialReflectionText={access.progress.reflection_text ?? ''}
      notice={notice}
    />
  );
}

export default function MissionStagePage({
  params,
  searchParams,
}: MissionStagePageProps) {
  return (
    <Suspense fallback={<WorkspaceLoadingShell />}>
      <MissionWorkspaceLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}
