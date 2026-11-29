import { NextResponse } from 'next/server';

import { SCAFFOLDING_LEVELS } from '@/lib/constants/levels';
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  getSessionFromCookies,
  signSessionToken,
} from '@/lib/services/auth.service';
import {
  MissionCompletionError,
  completeMissionWithReflection,
} from '@/lib/services/mission-gate.service';
import { completeMissionRequestSchema } from '@/lib/validation/schemas';

export async function POST(
  request: Request,
  context: { params: Promise<{ missionId: string }> }
): Promise<NextResponse> {
  // 1. Verifikasi sesi HttpOnly cookie
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json(
      { error: 'Sesi tidak valid atau telah berakhir.' },
      { status: 401 }
    );
  }

  // 2. Validasi parameter missionId ketat (1..5)
  const { missionId: rawMissionId } = await context.params;
  if (!/^[1-5]$/.test(rawMissionId)) {
    return NextResponse.json(
      { error: 'Parameter misi tidak valid.' },
      { status: 400 }
    );
  }

  const missionId = Number(rawMissionId);

  // 3. Parse & validasi payload refleksi dengan Zod
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format data refleksi tidak valid.' },
      { status: 400 }
    );
  }

  const parsed = completeMissionRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error:
          firstIssue?.message ??
          'Tuliskan refleksi singkat minimal 15 karakter ya.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    // 4. Orkestrasi penuntasan misi, buka Misi n+1, dan adaptasi fading scaffolding
    const result = await completeMissionWithReflection({
      studentId: session.studentId,
      missionId,
      reflectionText: parsed.data.reflectionText,
    });

    const previousLabel =
      SCAFFOLDING_LEVELS[result.adaptation.previousLevel].label;
    const nextLabel = SCAFFOLDING_LEVELS[result.adaptation.nextLevel].label;
    const nextMissionUrl = result.nextMissionId
      ? `/missions/${result.nextMissionId}/logic`
      : null;

    const response = NextResponse.json(
      {
        ok: true,
        alreadyCompleted: result.alreadyCompleted,
        missionId: result.missionId,
        nextMissionId: result.nextMissionId,
        nextMissionUrl,
        allMissionsCompleted: result.allMissionsCompleted,
        adaptation: {
          ...result.adaptation,
          previousLabel,
          nextLabel,
        },
      },
      { status: 200 }
    );

    // 5. Sinkronisasi cookie sesi HttpOnly bila currentLevel berubah
    if (result.adaptation.nextLevel !== session.currentLevel) {
      const updatedToken = await signSessionToken({
        studentId: session.studentId,
        currentLevel: result.adaptation.nextLevel,
        pretestCompleted: session.pretestCompleted,
      });

      response.cookies.set(SESSION_COOKIE_NAME, updatedToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: SESSION_MAX_AGE_SECONDS,
      });
    }

    return response;
  } catch (error: unknown) {
    if (error instanceof MissionCompletionError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode }
      );
    }

    const safeMessage =
      error instanceof Error ? error.message : 'Unknown server error';
    console.error(
      `[POST /api/missions/${missionId}/complete] Unexpected error:`,
      safeMessage
    );
    return NextResponse.json(
      { error: 'Terjadi gangguan saat menyelesaikan misi. Silakan coba lagi.' },
      { status: 500 }
    );
  }
}
