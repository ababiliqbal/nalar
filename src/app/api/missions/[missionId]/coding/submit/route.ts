import { NextResponse } from 'next/server';

import {
  generateCodingDebuggingFeedback,
  verifyCodingTestContract,
} from '@/lib/ai/coding-feedback';
import { sanitizeStudentText } from '@/lib/ai/prompt-builder';
import { getMissionById } from '@/lib/missions';
import type { PythonErrorType } from '@/lib/pyodide/types';
import { getSessionFromCookies } from '@/lib/services/auth.service';
import {
  assertStageAccess,
  getStudentCurrentLevel,
  markStagePassed,
  saveStageDraft,
} from '@/lib/services/mission-gate.service';
import {
  incrementMissionMetric,
  logAiInteraction,
  logCodeExecution,
} from '@/lib/services/telemetry.service';
import { codingSubmitRequestSchema } from '@/lib/validation/schemas';

/**
 * Next.js 16 (`cacheComponents: true`) otomatis mengunci seluruh Route Handler ke Node.js runtime
 * dan eksekusi dinamis per permintaan (`runtime` & `dynamic` segment export tidak kompatibel).
 */
export const maxDuration = 30;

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

  // 2. Validasi parameter missionId (Next.js 15+: await params)
  const { missionId: rawMissionId } = await context.params;
  if (!/^[1-5]$/.test(rawMissionId)) {
    return NextResponse.json(
      { error: 'Parameter misi tidak valid.' },
      { status: 400 }
    );
  }

  const missionId = Number(rawMissionId);
  const mission = getMissionById(missionId);
  if (!mission) {
    return NextResponse.json(
      { error: 'Misi tidak ditemukan.' },
      { status: 404 }
    );
  }

  try {
    // 3. Otorisasi ketat akses tahap coding di sisi server
    const access = await assertStageAccess(
      session.studentId,
      mission.id,
      'coding'
    );
    if (!access.allowed) {
      return NextResponse.json(
        {
          error: 'Tahap 4 (Coding) masih terkunci. Selesaikan tahap sebelumnya terlebih dahulu.',
          redirectUrl: access.redirectUrl,
        },
        { status: 403 }
      );
    }

    // 4. Parse & validasi payload eksekusi Pyodide dengan Zod
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Format data eksekusi kode tidak valid.' },
        { status: 400 }
      );
    }

    const parsed = codingSubmitRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? 'Data eksekusi kode tidak valid.',
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const payload = parsed.data;

    // 5. Ambil level scaffolding aktif siswa dari DB
    const currentLevel = await getStudentCurrentLevel(session.studentId);
    if (!currentLevel) {
      return NextResponse.json(
        { error: 'Profil siswa tidak ditemukan.' },
        { status: 401 }
      );
    }

    // 6. Verifikasi ulang kontrak test case secara deterministik di server
    const effectiveErrorType: PythonErrorType = payload.timedOut
      ? 'TimeoutError'
      : payload.errorType;

    const contract = verifyCodingTestContract(mission, {
      timedOut: payload.timedOut,
      errorType: effectiveErrorType,
      testResults: payload.testResults,
    });

    // 7. Simpan draf kode terbaru siswa
    await saveStageDraft(session.studentId, mission.id, 'coding', payload.code);

    // 8. Catat jejak eksekusi ke code_execution_logs & naikkan coding_attempts_count
    await Promise.all([
      logCodeExecution({
        studentId: session.studentId,
        missionId: mission.id,
        codeSnapshot: payload.code,
        stdout: payload.stdout,
        stderr: payload.stderr,
        errorType: effectiveErrorType,
        passedTests: contract.testsPassed,
        totalTests: contract.testsTotal,
        allPassed: contract.verifiedAllPassed,
        executionTimeMs: Math.round(payload.executionMs),
      }),
      incrementMissionMetric(
        session.studentId,
        mission.id,
        'coding_attempts_count'
      ),
    ]);

    // 9. Tandai coding_passed = true jika seluruh unit test misi terverifikasi lulus
    if (contract.verifiedAllPassed) {
      await markStagePassed(session.studentId, mission.id, 'coding');
    }

    // 10. Hasilkan umpan balik debugging AI Mentor (graceful degradation ke fallback deterministik)
    const feedback = await generateCodingDebuggingFeedback({
      mission,
      level: currentLevel,
      code: payload.code,
      stdout: payload.stdout,
      stderr: payload.stderr,
      errorType: effectiveErrorType,
      errorLine: payload.errorLine,
      testResults: contract.normalizedResults,
      allPassed: contract.verifiedAllPassed,
    });

    // 11. Catat interaksi AI debugging (Zero-PII) ke ai_interaction_logs
    await logAiInteraction({
      studentId: session.studentId,
      missionId: mission.id,
      stage: 'coding',
      interactionType: 'coding_feedback',
      promptLevel: currentLevel,
      inputText: sanitizeStudentText(payload.code, 10000),
      responseText: feedback.feedbackMessage,
      structuredResultJson: {
        allPassed: contract.verifiedAllPassed,
        testsPassed: contract.testsPassed,
        testsTotal: contract.testsTotal,
        errorType: effectiveErrorType,
        errorLine: payload.errorLine,
        timedOut: payload.timedOut,
      },
      modelUsed: feedback.modelUsed,
      keyAlias: feedback.keyAlias,
      source: feedback.source,
      latencyMs: feedback.latencyMs,
      isPassed: contract.verifiedAllPassed,
    });

    return NextResponse.json(
      {
        allPassed: contract.verifiedAllPassed,
        testsPassed: contract.testsPassed,
        testsTotal: contract.testsTotal,
        feedbackMessage: feedback.feedbackMessage,
        source: feedback.source,
        codingPassed: contract.verifiedAllPassed,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const safeMessage =
      error instanceof Error ? error.message : 'Unknown server error';
    console.error(
      `[POST /api/missions/${missionId}/coding/submit] Unexpected error:`,
      safeMessage
    );
    return NextResponse.json(
      {
        error:
          'Terjadi gangguan saat menyimpan hasil eksekusi kode. Silakan coba lagi.',
      },
      { status: 500 }
    );
  }
}
