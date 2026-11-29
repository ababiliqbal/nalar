import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import { MISSION_TEST_FIXTURES } from '@/lib/__tests__/fixtures/mission-reference-solutions';
import { MISSIONS } from '@/lib/missions';
import { buildRunnerBootstrapScript } from '@/lib/pyodide/python-harness';
import type { PythonWorkerResultPayload } from '@/lib/pyodide/types';
import type { PythonTestCase } from '@/lib/types/domain';

interface PythonCommandSpec {
  readonly command: string;
  readonly prefixArgs: readonly string[];
}

const PYTHON_EXEC_TIMEOUT_MS = 5_000;
const BOOTSTRAP_SCRIPT = buildRunnerBootstrapScript();

const DRIVER_SCRIPT = [
  BOOTSTRAP_SCRIPT,
  '',
  'def _nalar_cli_entry():',
  '    raw_stdin = sys.stdin.read()',
  '    envelope = json.loads(raw_stdin)',
  '    result_json = _nalar_run_submission(envelope["studentCode"], envelope["testCasesJson"])',
  '    sys.stdout.write(result_json)',
  '',
  '_nalar_cli_entry()',
].join('\n');

let cachedPythonSpec: PythonCommandSpec | null = null;

function resolvePythonExecutable(): PythonCommandSpec {
  if (cachedPythonSpec !== null) {
    return cachedPythonSpec;
  }

  const candidates: readonly PythonCommandSpec[] = [
    { command: 'python3', prefixArgs: [] },
    { command: 'python', prefixArgs: [] },
    { command: 'py', prefixArgs: ['-3'] },
  ];

  for (const candidate of candidates) {
    const probe = spawnSync(
      candidate.command,
      [...candidate.prefixArgs, '--version'],
      {
        encoding: 'utf8',
        timeout: PYTHON_EXEC_TIMEOUT_MS,
      }
    );

    const versionOutput = `${probe.stdout ?? ''} ${probe.stderr ?? ''}`;
    if (probe.status === 0 && /Python 3\./i.test(versionOutput)) {
      cachedPythonSpec = candidate;
      return candidate;
    }
  }

  throw new Error(
    'Python 3 tidak ditemukan di mesin pengujian (sudah mencoba python3, python, dan py -3). Pasang Python 3 agar suite oracle harness dapat dieksekusi.'
  );
}

function executeWithLocalPython(
  studentCode: string,
  testCases: readonly PythonTestCase[]
): PythonWorkerResultPayload {
  const py = resolvePythonExecutable();

  const envelope = JSON.stringify({
    studentCode,
    testCasesJson: JSON.stringify(testCases),
  });

  const proc = spawnSync(py.command, [...py.prefixArgs, '-c', DRIVER_SCRIPT], {
    input: envelope,
    encoding: 'utf8',
    timeout: PYTHON_EXEC_TIMEOUT_MS,
    maxBuffer: 2 * 1024 * 1024,
  });

  if (proc.error) {
    throw new Error(
      `Eksekusi Python lokal gagal (${proc.error.message}). Pastikan tidak ada infinite loop atau hang.`
    );
  }

  if (proc.status !== 0) {
    throw new Error(
      `Proses Python lokal keluar dengan kode ${String(proc.status)}: ${proc.stderr || proc.stdout}`
    );
  }

  return JSON.parse(proc.stdout) as PythonWorkerResultPayload;
}

describe('Mission 1–5 Python Harness Oracle & Mutation Testing (buildRunnerBootstrapScript)', () => {
  describe('1. Positive Test (Oracle): seluruh referenceSolution lulus 100% testCases Misi 1–5', () => {
    for (const mission of MISSIONS) {
      it(`Misi ${mission.id} (${mission.slug}): referenceSolution lulus semua ${mission.stages.coding.testCases.length} test case tanpa error`, () => {
        const fixture = MISSION_TEST_FIXTURES[mission.id];
        const result = executeWithLocalPython(
          fixture.referenceSolution,
          mission.stages.coding.testCases
        );

        expect(result.errorType).toBeNull();
        expect(result.errorMessage).toBeNull();
        expect(result.ok).toBe(true);
        expect(result.allPassed).toBe(true);
        expect(result.testResults).toHaveLength(
          mission.stages.coding.testCases.length
        );
        expect(result.testResults.every((item) => item.passed)).toBe(true);
      });
    }
  });

  describe('2. Starter Code Sanity Check: starterCode mentah Misi 1–5 wajib gagal (allPassed === false)', () => {
    for (const mission of MISSIONS) {
      it(`Misi ${mission.id} (${mission.slug}): starterCode mentah tidak boleh lulus`, () => {
        const result = executeWithLocalPython(
          mission.stages.coding.starterCode,
          mission.stages.coding.testCases
        );

        expect(result.allPassed).toBe(false);
        expect(result.ok).toBe(false);

        if (mission.id === 5) {
          // Bug 1 terencana Misi 5: kurang titik dua (:) pada baris `if len(daftar_harga) == 0`
          expect(result.errorType).toBe('SyntaxError');
          expect(result.errorLine).toBe(2);
        }
      });
    }
  });

  describe('3. Mutation Testing: setiap mutan cacat logika/batas wajib terbunuh (allPassed === false)', () => {
    for (const mission of MISSIONS) {
      const fixture = MISSION_TEST_FIXTURES[mission.id];

      for (const mutant of fixture.mutants) {
        it(`Misi ${mission.id} membunuh mutan [${mutant.id}] — ${mutant.description}`, () => {
          const result = executeWithLocalPython(
            mutant.code,
            mission.stages.coding.testCases
          );

          expect(result.allPassed).toBe(false);
          expect(result.testResults.some((item) => !item.passed)).toBe(true);
        });
      }
    }
  });

  describe('4. Sandbox Guard Verification (anti-input() & BoundedStream 16 KB)', () => {
    const dummyTests: PythonTestCase[] = [
      {
        id: 'guard-t1',
        label: 'Dummy sanity assertion',
        isEdgeCase: false,
        harnessCode: 'assert True',
      },
    ];

    it('menangkap panggilan input() secara bersih sebagai RuntimeError tanpa membuat proses menggantung', () => {
      const result = executeWithLocalPython(
        'nama = input("masukkan:")\nprint(nama)\n',
        dummyTests
      );

      expect(result.allPassed).toBe(false);
      expect(result.errorType).toBe('RuntimeError');
      expect(result.errorMessage).toContain('input()');
    });

    it('memotong stdout > 20.000 karakter melalui BoundedStream (~16 KB + penanda pemotongan)', () => {
      const result = executeWithLocalPython(
        'for _ in range(1000):\n    print("A" * 25)\n',
        dummyTests
      );

      expect(result.allPassed).toBe(true);
      expect(result.stdout).toContain('[output dipotong karena terlalu panjang]');
      // 16.384 karakter batas keras + panjang teks penanda pemotongan (~42 karakter)
      expect(result.stdout.length).toBeGreaterThanOrEqual(16_384);
      expect(result.stdout.length).toBeLessThanOrEqual(16_500);
    });
  });
});
