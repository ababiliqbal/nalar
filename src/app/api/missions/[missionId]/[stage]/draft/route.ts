import { NextResponse } from 'next/server';

import { parseMissionRouteParams } from '@/lib/missions/workspace-helpers';
import { getSessionFromCookies } from '@/lib/services/auth.service';
import {
  assertStageAccess,
  saveStageDraft,
} from '@/lib/services/mission-gate.service';
import { stageDraftUpdateSchema } from '@/lib/validation/schemas';

export async function PUT(
  request: Request,
  context: { params: Promise<{ missionId: string; stage: string }> }
): Promise<NextResponse> {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json(
      { error: 'Sesi tidak valid atau telah berakhir.' },
      { status: 401 }
    );
  }

  const { missionId: rawMissionId, stage: rawStage } = await context.params;
  const parsedParams = parseMissionRouteParams(rawMissionId, rawStage);
  if (!parsedParams) {
    return NextResponse.json(
      { error: 'Parameter misi atau tahap tidak valid.' },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format payload draf tidak valid.' },
      { status: 400 }
    );
  }

  const parsedBody = stageDraftUpdateSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    const firstIssue = parsedBody.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message ?? 'Konten draf tidak valid.',
        fieldErrors: parsedBody.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const access = await assertStageAccess(
      session.studentId,
      parsedParams.missionId,
      parsedParams.stage
    );
    if (!access.allowed) {
      return NextResponse.json(
        {
          error: 'Tahap atau misi ini masih terkunci.',
          redirectUrl: access.redirectUrl,
        },
        { status: 403 }
      );
    }

    const { savedAt } = await saveStageDraft(
      session.studentId,
      parsedParams.missionId,
      parsedParams.stage,
      parsedBody.data.contentText
    );

    return NextResponse.json({ savedAt }, { status: 200 });
  } catch (error: unknown) {
    const safeMessage =
      error instanceof Error ? error.message : 'Unknown server error';
    console.error(
      `[PUT /api/missions/${parsedParams.missionId}/${parsedParams.stage}/draft] Unexpected error:`,
      safeMessage
    );
    return NextResponse.json(
      { error: 'Gagal menyimpan draf ke server.' },
      { status: 500 }
    );
  }
}
