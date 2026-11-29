import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getMissionById } from '@/lib/missions';
import { buildPublicStagePayload } from '@/lib/missions/workspace-helpers';
import {
  EXECUTION_TIMEOUT_MS,
  PyodideRunnerClient,
} from '@/lib/pyodide/pyodide-client';
import { classifyPythonError } from '@/lib/pyodide/python-harness';
import type {
  WorkerEventListener,
  WorkerInboundMessage,
  WorkerLike,
  WorkerOutboundMessage,
} from '@/lib/pyodide/types';
import type { PythonTestCase } from '@/lib/types/domain';

class MockWorker implements WorkerLike {
  readonly postedMessages: WorkerInboundMessage[] = [];
  terminatedCount = 0;

  private messageListeners = new Set<WorkerEventListener>();
  private errorListeners = new Set<WorkerEventListener>();
  private onPostMessage?: (
    msg: WorkerInboundMessage,
    worker: MockWorker
  ) => void;

  constructor(
    onPostMessage?: (msg: WorkerInboundMessage, worker: MockWorker) => void
  ) {
    this.onPostMessage = onPostMessage;
  }

  postMessage(message: unknown): void {
    const typed = message as WorkerInboundMessage;
    this.postedMessages.push(typed);
    this.onPostMessage?.(typed, this);
  }

  terminate(): void {
    this.terminatedCount += 1;
  }

  addEventListener(
    type: 'message' | 'error',
    listener: WorkerEventListener
  ): void {
    if (type === 'message') {
      this.messageListeners.add(listener);
    } else {
      this.errorListeners.add(listener);
    }
  }

  removeEventListener(
    type: 'message' | 'error',
    listener: WorkerEventListener
  ): void {
    if (type === 'message') {
      this.messageListeners.delete(listener);
    } else {
      this.errorListeners.delete(listener);
    }
  }

  emitMessage(data: WorkerOutboundMessage): void {
    for (const listener of this.messageListeners) {
      listener({ data });
    }
  }
}

const SAMPLE_TESTS: PythonTestCase[] = [
  {
    id: 'm1-t1',
    label: 'Kasus hujan tanpa banjir',
    isEdgeCase: false,
    harnessCode: 'assert pilih_rute(True, False, False) == "Jalur B"',
  },
  {
    id: 'm1-t6',
    label: 'Semua jalur gagal',
    isEdgeCase: true,
    harnessCode:
      'assert pilih_rute(True, True, False) == "Tidak Ada Jalur Aman"',
  },
];

describe('pyodide-client.ts & python-harness.ts — Isolated Worker & 4s Watchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. prefetch() bersifat idempoten: dipanggil 3 kali hanya membuat 1 worker dan 1 pesan INIT', async () => {
    const workers: MockWorker[] = [];
    const workerFactory = vi.fn(() => {
      const worker = new MockWorker((msg, self) => {
        if (msg.type === 'INIT') {
          setTimeout(() => self.emitMessage({ type: 'READY' }), 50);
        }
      });
      workers.push(worker);
      return worker;
    });

    const client = new PyodideRunnerClient({ workerFactory });

    const p1 = client.prefetch();
    const p2 = client.prefetch();
    const p3 = client.prefetch();

    await vi.advanceTimersByTimeAsync(50);
    await Promise.all([p1, p2, p3]);

    expect(workerFactory).toHaveBeenCalledTimes(1);
    expect(workers[0]?.postedMessages.filter((m) => m.type === 'INIT')).toHaveLength(1);
    expect(client.getStatus()).toBe('ready');

    // Panggilan ke-4 saat sudah ready juga tidak membuat worker baru
    await client.prefetch();
    expect(workerFactory).toHaveBeenCalledTimes(1);

    client.dispose();
  });

  it('2. eksekusi normal berhasil mengembalikan allPassed: true, timedOut: false, dan membersihkan watchdog', async () => {
    const worker = new MockWorker((msg, self) => {
      if (msg.type === 'INIT') {
        self.emitMessage({ type: 'READY' });
      } else if (msg.type === 'RUN') {
        setTimeout(() => {
          self.emitMessage({
            type: 'RESULT',
            runId: msg.runId,
            payload: {
              ok: true,
              allPassed: true,
              stdout: 'ok\n',
              stderr: '',
              errorType: null,
              errorMessage: null,
              errorLine: null,
              testResults: SAMPLE_TESTS.map((tc) => ({
                id: tc.id,
                label: tc.label,
                isEdgeCase: tc.isEdgeCase,
                passed: true,
                errorMessage: null,
              })),
            },
          });
        }, 120);
      }
    });

    const client = new PyodideRunnerClient({ workerFactory: () => worker });
    const runPromise = client.runCode('def pilih_rute(h, b, u): pass', SAMPLE_TESTS);

    await vi.advanceTimersByTimeAsync(120);
    const result = await runPromise;

    expect(result.ok).toBe(true);
    expect(result.allPassed).toBe(true);
    expect(result.timedOut).toBe(false);
    expect(result.errorType).toBeNull();
    expect(result.testResults).toHaveLength(2);
    expect(result.testResults.every((r) => r.passed)).toBe(true);
    expect(worker.terminatedCount).toBe(0);

    // Memajukan timer lewat 4 detik setelah selesai TIDAK men-terminate worker (watchdog sudah dibersihkan)
    await vi.advanceTimersByTimeAsync(EXECUTION_TIMEOUT_MS + 1000);
    expect(worker.terminatedCount).toBe(0);
    expect(client.getStatus()).toBe('ready');

    client.dispose();
  });

  it('3. watchdog infinite loop (4.000 ms): terminate worker 1x, kembalikan TimeoutError, dan respawn worker baru', async () => {
    const createdWorkers: MockWorker[] = [];
    const workerFactory = vi.fn(() => {
      const worker = new MockWorker((msg, self) => {
        if (msg.type === 'INIT') {
          self.emitMessage({ type: 'READY' });
        }
        // Sengaja TIDAK membalas pesan RUN untuk simulasi `while True: pass`
      });
      createdWorkers.push(worker);
      return worker;
    });

    const client = new PyodideRunnerClient({
      workerFactory,
      executionTimeoutMs: 4_000,
    });

    const runPromise = client.runCode('while True:\n    pass', SAMPLE_TESTS);

    await vi.advanceTimersByTimeAsync(4_000);
    const result = await runPromise;

    expect(createdWorkers[0]?.terminatedCount).toBe(1);
    expect(result.ok).toBe(false);
    expect(result.allPassed).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(result.errorType).toBe('TimeoutError');
    expect(result.errorMessage).toContain('infinite loop');
    expect(result.testResults.every((r) => !r.passed)).toBe(true);

    // Worker kedua sudah di-respawn di latar belakang
    expect(workerFactory).toHaveBeenCalledTimes(2);
    expect(createdWorkers).toHaveLength(2);
    expect(client.getStatus()).toBe('ready');

    client.dispose();
  });

  it('4. pemulihan pasca-timeout: runCode berikutnya memakai worker baru dan sukses normal', async () => {
    let instanceCounter = 0;
    const workerFactory = vi.fn(() => {
      instanceCounter += 1;
      const workerNumber = instanceCounter;

      return new MockWorker((msg, self) => {
        if (msg.type === 'INIT') {
          self.emitMessage({ type: 'READY' });
        } else if (msg.type === 'RUN' && workerNumber === 2) {
          self.emitMessage({
            type: 'RESULT',
            runId: msg.runId,
            payload: {
              ok: true,
              allPassed: true,
              stdout: '',
              stderr: '',
              errorType: null,
              errorMessage: null,
              errorLine: null,
              testResults: SAMPLE_TESTS.map((tc) => ({
                id: tc.id,
                label: tc.label,
                isEdgeCase: tc.isEdgeCase,
                passed: true,
                errorMessage: null,
              })),
            },
          });
        }
      });
    });

    const client = new PyodideRunnerClient({
      workerFactory,
      executionTimeoutMs: 4_000,
    });

    // Run 1: infinite loop -> timeout & respawn worker #2
    const firstRun = client.runCode('while True: pass', SAMPLE_TESTS);
    await vi.advanceTimersByTimeAsync(4_000);
    const firstResult = await firstRun;
    expect(firstResult.timedOut).toBe(true);

    // Run 2: dijalankan pada worker #2 dan lulus 100%
    const secondResult = await client.runCode(
      'def pilih_rute(h, b, u): return "Jalur B"',
      SAMPLE_TESTS
    );
    expect(secondResult.timedOut).toBe(false);
    expect(secondResult.allPassed).toBe(true);
    expect(workerFactory).toHaveBeenCalledTimes(2);

    client.dispose();
  });

  it('5. INIT_ERROR mengubah status menjadi error dan runCode berikutnya bisa mencoba inisialisasi ulang tanpa terkunci', async () => {
    let attempt = 0;
    const workerFactory = vi.fn(() => {
      attempt += 1;
      const currentAttempt = attempt;

      return new MockWorker((msg, self) => {
        if (msg.type === 'INIT') {
          if (currentAttempt === 1) {
            self.emitMessage({
              type: 'INIT_ERROR',
              message: 'CDN Pyodide tidak dapat dijangkau',
            });
          } else {
            self.emitMessage({ type: 'READY' });
          }
        } else if (msg.type === 'RUN') {
          self.emitMessage({
            type: 'RESULT',
            runId: msg.runId,
            payload: {
              ok: true,
              allPassed: true,
              stdout: '',
              stderr: '',
              errorType: null,
              errorMessage: null,
              errorLine: null,
              testResults: SAMPLE_TESTS.map((tc) => ({
                id: tc.id,
                label: tc.label,
                isEdgeCase: tc.isEdgeCase,
                passed: true,
                errorMessage: null,
              })),
            },
          });
        }
      });
    });

    const client = new PyodideRunnerClient({ workerFactory });

    // Prefetch pertama gagal jaringan -> status error, tidak melempar rejection
    await client.prefetch();
    expect(client.getStatus()).toBe('error');

    // runCode berikutnya mencoba ulang INIT pada worker baru dan berhasil
    const recovered = await client.runCode('x = 1', SAMPLE_TESTS);
    expect(workerFactory).toHaveBeenCalledTimes(2);
    expect(recovered.allPassed).toBe(true);
    expect(client.getStatus()).toBe('ready');

    client.dispose();
  });

  it('6. classifyPythonError memetakan exception Python kanonik dan fallback unknown ke RuntimeError', () => {
    expect(classifyPythonError('SyntaxError', '')).toBe('SyntaxError');
    expect(classifyPythonError('IndentationError', '')).toBe(
      'IndentationError'
    );
    expect(classifyPythonError('TabError', '')).toBe('IndentationError');
    expect(classifyPythonError('NameError', '')).toBe('NameError');
    expect(classifyPythonError('TypeError', '')).toBe('TypeError');
    expect(classifyPythonError('AssertionError', '')).toBe('AssertionError');
    expect(classifyPythonError('KeyError', 'KeyError: "foo"')).toBe(
      'RuntimeError'
    );
    expect(classifyPythonError(null, 'ZeroDivisionError: division by zero')).toBe(
      'ZeroDivisionError'
    );
    expect(classifyPythonError(null, '')).toBeNull();
  });

  it('7. buildPublicStagePayload untuk tahap coding menyertakan testCases tanpa membocorkan rubricCriteria & staticHints', () => {
    const mission1 = getMissionById(1)!;
    const codingPayload = buildPublicStagePayload(mission1, 'coding');

    expect(codingPayload.testCases).toEqual(mission1.stages.coding.testCases);
    expect(codingPayload.testCases?.length).toBeGreaterThanOrEqual(5);

    const serialized = JSON.stringify(codingPayload);
    expect(serialized).not.toContain('rubricCriteria');
    expect(serialized).not.toContain('staticHints');
  });
});
