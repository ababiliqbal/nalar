import 'server-only';

import { GoogleGenAI } from '@google/genai';

import {
  getGeminiKeyPool,
  type IGeminiKeyPool,
} from '@/lib/ai/gemini-pool';
import {
  buildCodingFeedbackPrompt,
  type CodingTestResultSummary,
} from '@/lib/ai/prompt-builder';
import type {
  PythonErrorType,
  PythonTestCaseResult,
} from '@/lib/pyodide/types';
import type {
  MissionDefinition,
  ScaffoldingLevelCode,
} from '@/lib/types/domain';

export interface CodingTestContractPayload {
  timedOut: boolean;
  errorType: PythonErrorType;
  testResults: readonly PythonTestCaseResult[];
}

export interface CodingTestContractResult {
  testsPassed: number;
  testsTotal: number;
  verifiedAllPassed: boolean;
  hasContractMismatch: boolean;
  normalizedResults: PythonTestCaseResult[];
}

export interface DeterministicDebuggingFallbackInput {
  errorType: PythonErrorType;
  errorLine: number | null;
  testResults: readonly PythonTestCaseResult[];
  allPassed: boolean;
}

export interface GenerateCodingFeedbackInput {
  mission: MissionDefinition;
  level: ScaffoldingLevelCode;
  code: string;
  stdout: string;
  stderr: string;
  errorType: PythonErrorType;
  errorLine?: number | null;
  testResults: readonly PythonTestCaseResult[];
  allPassed: boolean;
  pool?: IGeminiKeyPool;
}

export interface GenerateCodingFeedbackResult {
  feedbackMessage: string;
  source: 'ai' | 'fallback';
  modelUsed: string | null;
  keyAlias: string | null;
  latencyMs: number;
}

/**
 * Memverifikasi kelengkapan kontrak unit test Tahap 4 di sisi server terhadap
 * daftar resmi `mission.stages.coding.testCases` tanpa mempercayai flag `allPassed`
 * mentah dari klien.
 */
export function verifyCodingTestContract(
  mission: MissionDefinition,
  payload: CodingTestContractPayload
): CodingTestContractResult {
  const officialCases = mission.stages.coding.testCases;
  const officialIds = new Set(officialCases.map((tc) => tc.id));

  const seenIds = new Set<string>();
  const duplicateIds = new Set<string>();
  const submittedById = new Map<string, PythonTestCaseResult>();
  let hasUnknownId = false;

  for (const item of payload.testResults) {
    if (!officialIds.has(item.id)) {
      hasUnknownId = true;
      continue;
    }
    if (seenIds.has(item.id)) {
      duplicateIds.add(item.id);
      continue;
    }
    seenIds.add(item.id);
    submittedById.set(item.id, item);
  }

  let hasMissingOfficialId = false;
  const normalizedResults: PythonTestCaseResult[] = officialCases.map((tc) => {
    if (duplicateIds.has(tc.id)) {
      return {
        id: tc.id,
        label: tc.label,
        isEdgeCase: tc.isEdgeCase,
        passed: false,
        errorMessage: 'Hasil pengujian duplikat tidak valid.',
      };
    }

    const submitted = submittedById.get(tc.id);
    if (!submitted) {
      hasMissingOfficialId = true;
      return {
        id: tc.id,
        label: tc.label,
        isEdgeCase: tc.isEdgeCase,
        passed: false,
        errorMessage: 'Hasil pengujian untuk kasus ini tidak ditemukan.',
      };
    }

    const safePassed =
      !payload.timedOut && !payload.errorType && Boolean(submitted.passed);

    return {
      id: tc.id,
      label: tc.label,
      isEdgeCase: tc.isEdgeCase,
      passed: safePassed,
      errorMessage: safePassed ? null : submitted.errorMessage,
    };
  });

  const testsTotal = officialCases.length;
  const testsPassed = normalizedResults.filter((item) => item.passed).length;
  const hasContractMismatch =
    duplicateIds.size > 0 || hasMissingOfficialId || hasUnknownId;

  const verifiedAllPassed =
    !hasContractMismatch &&
    !payload.timedOut &&
    !payload.errorType &&
    testsTotal > 0 &&
    testsPassed === testsTotal;

  return {
    testsPassed,
    testsTotal,
    verifiedAllPassed,
    hasContractMismatch,
    normalizedResults,
  };
}

/**
 * Menghasilkan umpan balik debugging Sokratis deterministik dalam Bahasa Indonesia
 * tanpa pernah membocorkan kode solusi lengkap (digunakan saat seluruh Gemini key cooldown).
 */
export function buildDeterministicDebuggingFallback(
  input: DeterministicDebuggingFallbackInput
): string {
  const { errorType, errorLine, testResults, allPassed } = input;
  const lineHint =
    typeof errorLine === 'number' && errorLine > 0
      ? ` di baris ${errorLine}`
      : '';

  if (allPassed) {
    return 'Kerja bagus! Seluruh unit test sudah lulus untuk kasus normal maupun kasus ekstrem. Langkah berikutnya, siapkan refleksi singkat tentang pola logika yang paling membantumu pada misi ini.';
  }

  if (errorType === 'TimeoutError') {
    return 'Program berhenti karena melewati batas 4 detik (kemungkinan infinite loop). Coba periksa syarat berhenti pada perulanganmu: apakah variabel penghitung atau batasnya benar-benar berubah di setiap iterasi?';
  }

  if (errorType === 'SyntaxError') {
    return `Ada kesalahan tata bahasa Python${lineHint}. Coba periksa apakah tanda titik dua \`:\` di akhir \`def\`/\`if\`/\`elif\`/\`else\`/\`for\`/\`while\`, tanda kurung, atau tanda kutip sudah lengkap dan berpasangan.`;
  }

  if (errorType === 'IndentationError') {
    return `Ada ketidaksesuaian indentasi${lineHint}. Pastikan setiap blok di dalam fungsi, \`if\`, atau perulangan menjorok konsisten dengan 4 spasi (jangan mencampur spasi dan tab).`;
  }

  if (errorType === 'NameError') {
    return `Python tidak mengenali sebuah nama variabel atau fungsi${lineHint}. Cek kembali ejaan huruf besar-kecilnya, dan pastikan nama fungsi utama sudah sama persis dengan instruksi misi.`;
  }

  if (errorType === 'TypeError' || errorType === 'ValueError') {
    return `Terjadi ketidakcocokan tipe atau nilai data${lineHint}. Coba telusuri tipe parameter yang diterima fungsimu (angka, teks, boolean, atau list) sebelum melakukan operasi atau perbandingan.`;
  }

  if (errorType === 'IndexError') {
    return `Indeks list keluar dari batas${lineHint}. Ingat bahwa indeks Python dimulai dari \`0\` hingga \`len(daftar) - 1\`—coba cek batas perulangan atau kasus saat daftar kosong.`;
  }

  if (errorType === 'ZeroDivisionError') {
    return `Terjadi pembagian dengan nol${lineHint}. Coba tambahkan pengecekan kondisi khusus sebelum membagi agar nilai pembagi \`0\` ditangani dengan aman.`;
  }

  const firstFailed = testResults.find((tc) => !tc.passed);
  if (firstFailed) {
    const edgeNote = firstFailed.isEdgeCase ? ' (kasus ekstrem / edge case)' : '';
    return `Kodenya sudah bisa berjalan, tetapi masih gagal pada pengujian **"${firstFailed.label}"**${edgeNote}. Coba telusuri alur \`if\`/\`elif\` atau perulanganmu langkah demi langkah untuk input kasus tersebut dan bandingkan nilai \`return\`-nya dengan aturan misi.`;
  }

  return 'Eksekusi kode belum lulus seluruh pengujian. Periksa pesan error pada Panel Output Terminal dan telusuri alur input hingga nilai kembalian fungsimu satu langkah demi satu langkah.';
}

/**
 * Menghasilkan umpan balik debugging faktual untuk Tahap 4 via Gemini Key Pool
 * dengan Graceful Degradation otomatis ke fallback deterministik.
 */
export async function generateCodingDebuggingFeedback(
  input: GenerateCodingFeedbackInput
): Promise<GenerateCodingFeedbackResult> {
  const {
    mission,
    level,
    code,
    stdout,
    stderr,
    errorType,
    errorLine = null,
    testResults,
    allPassed,
  } = input;

  const promptTestResults: CodingTestResultSummary[] = testResults.map((tc) => ({
    id: tc.id,
    label: tc.label,
    isEdgeCase: tc.isEdgeCase,
    passed: tc.passed,
    message: tc.errorMessage ?? undefined,
  }));

  const { systemInstruction, userPrompt } = buildCodingFeedbackPrompt({
    mission,
    level,
    code,
    stdout,
    stderr,
    errorType,
    testResults: promptTestResults,
    allPassed,
  });

  const startedAt = Date.now();

  try {
    const pool = input.pool ?? getGeminiKeyPool();
    const execution = await pool.executeWithFailover(
      'mentor',
      async (apiKey, modelName) => {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
          model: modelName,
          contents: userPrompt,
          config: {
            systemInstruction,
            temperature: 0.3,
            maxOutputTokens: 350,
          },
        });
        return (response.text ?? '').trim();
      }
    );

    if (execution.result.length > 0) {
      return {
        feedbackMessage: execution.result,
        source: 'ai',
        modelUsed: execution.modelUsed,
        keyAlias: execution.keyAlias,
        latencyMs: execution.latencyMs,
      };
    }
  } catch (error: unknown) {
    const safeMessage =
      error instanceof Error ? error.message : 'Unknown AI inference error';
    console.warn(
      '[coding-feedback] AI Mentor unavailable, degrading to deterministic fallback:',
      safeMessage
    );
  }

  return {
    feedbackMessage: buildDeterministicDebuggingFallback({
      errorType,
      errorLine,
      testResults,
      allPassed,
    }),
    source: 'fallback',
    modelUsed: null,
    keyAlias: null,
    latencyMs: Math.max(0, Date.now() - startedAt),
  };
}
