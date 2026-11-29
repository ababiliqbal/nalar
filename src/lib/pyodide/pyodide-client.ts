import {
  buildRunnerBootstrapScript,
  classifyPythonError,
} from '@/lib/pyodide/python-harness';
import type {
  PyodideEngineStatus,
  PythonExecutionResult,
  PythonTestCaseResult,
  WorkerErrorEventLike,
  WorkerInboundMessage,
  WorkerLike,
  WorkerMessageEventLike,
  WorkerOutboundMessage,
} from '@/lib/pyodide/types';
import type { PythonTestCase } from '@/lib/types/domain';

export const EXECUTION_TIMEOUT_MS = 4_000;
export const INIT_TIMEOUT_MS = 30_000;
export const DEFAULT_PYODIDE_CDN =
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

const INFINITE_LOOP_ERROR_MESSAGE =
  'Program dihentikan otomatis setelah 4 detik karena kemungkinan terjadi perulangan tanpa henti (infinite loop). Periksa kembali kondisi berhenti pada perulanganmu.';

export type StatusListener = (status: PyodideEngineStatus) => void;

export interface PyodideRunnerClientOptions {
  workerFactory?: () => WorkerLike;
  cdnUrl?: string;
  executionTimeoutMs?: number;
  initTimeoutMs?: number;
}

interface PendingRun {
  runId: string;
  testCases: readonly PythonTestCase[];
  startedAt: number;
  watchdogTimer: ReturnType<typeof setTimeout>;
  resolve: (result: PythonExecutionResult) => void;
}

function createDefaultBrowserWorker(): WorkerLike {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    throw new Error(
      'Pyodide Web Worker hanya dapat dijalankan di lingkungan browser.'
    );
  }
  return new Worker('/workers/pyodide.worker.js') as unknown as WorkerLike;
}

function resolveDefaultCdnUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_PYODIDE_CDN?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_PYODIDE_CDN;
}

function makeFailedTestResults(
  testCases: readonly PythonTestCase[],
  reason: string
): PythonTestCaseResult[] {
  return testCases.map((tc) => ({
    id: tc.id,
    label: tc.label,
    isEdgeCase: tc.isEdgeCase,
    passed: false,
    errorMessage: reason,
  }));
}

function isOutboundMessage(data: unknown): data is WorkerOutboundMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    typeof (data as { type: unknown }).type === 'string'
  );
}

/**
 * Orkestrator eksekusi Python berbasis Pyodide Web Worker dengan Watchdog Timer 4 detik,
 * auto-respawn pasca infinite loop, dan lazy prefetch idempoten.
 */
export class PyodideRunnerClient {
  private readonly workerFactory: () => WorkerLike;
  private readonly cdnUrl: string;
  private readonly executionTimeoutMs: number;
  private readonly initTimeoutMs: number;

  private worker: WorkerLike | null = null;
  private status: PyodideEngineStatus = 'idle';
  private listeners = new Set<StatusListener>();

  private initPromise: Promise<void> | null = null;
  private initResolve: (() => void) | null = null;
  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private lastInitError: string | null = null;

  private activeRun: PendingRun | null = null;
  private runSequence = 0;

  private readonly boundOnMessage: (
    event: WorkerMessageEventLike | WorkerErrorEventLike
  ) => void;
  private readonly boundOnError: (
    event: WorkerMessageEventLike | WorkerErrorEventLike
  ) => void;

  constructor(options: PyodideRunnerClientOptions = {}) {
    this.workerFactory = options.workerFactory ?? createDefaultBrowserWorker;
    this.cdnUrl = options.cdnUrl ?? resolveDefaultCdnUrl();
    this.executionTimeoutMs =
      options.executionTimeoutMs ?? EXECUTION_TIMEOUT_MS;
    this.initTimeoutMs = options.initTimeoutMs ?? INIT_TIMEOUT_MS;

    this.boundOnMessage = (event) => {
      if ('data' in event) {
        this.handleWorkerMessage(event.data);
      }
    };
    this.boundOnError = (event) => {
      const message =
        'message' in event && typeof event.message === 'string'
          ? event.message
          : 'Terjadi kesalahan pada Pyodide Web Worker.';
      this.handleWorkerCrash(message);
    };
  }

  getStatus(): PyodideEngineStatus {
    return this.status;
  }

  subscribeStatus(listener: StatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setStatus(nextStatus: PyodideEngineStatus): void {
    if (this.status === nextStatus) {
      return;
    }
    this.status = nextStatus;
    for (const listener of this.listeners) {
      listener(nextStatus);
    }
  }

  private clearInitTimer(): void {
    if (this.initTimer !== null) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
  }

  private finishInitPromise(): void {
    this.clearInitTimer();
    const resolver = this.initResolve;
    this.initResolve = null;
    this.initPromise = null;
    resolver?.();
  }

  private teardownWorker(): void {
    this.clearInitTimer();

    if (this.worker) {
      this.worker.removeEventListener('message', this.boundOnMessage);
      this.worker.removeEventListener('error', this.boundOnError);
      try {
        this.worker.terminate();
      } catch {
        // Abaikan error terminasi worker
      }
      this.worker = null;
    }
  }

  private handleWorkerMessage(rawData: unknown): void {
    if (!isOutboundMessage(rawData)) {
      return;
    }

    if (rawData.type === 'STATUS') {
      if (this.status !== 'running') {
        this.setStatus(rawData.status);
      }
      return;
    }

    if (rawData.type === 'READY') {
      this.lastInitError = null;
      this.setStatus('ready');
      this.finishInitPromise();
      return;
    }

    if (rawData.type === 'INIT_ERROR') {
      this.lastInitError =
        rawData.message || 'Gagal memuat runtime Python dari CDN.';
      this.teardownWorker();
      this.setStatus('error');
      this.finishInitPromise();
      return;
    }

    if (rawData.type === 'RESULT') {
      const pending = this.activeRun;
      if (!pending || pending.runId !== rawData.runId) {
        return;
      }

      clearTimeout(pending.watchdogTimer);
      this.activeRun = null;
      this.setStatus('ready');

      const p = rawData.payload;
      const executionMs = Math.max(0, Date.now() - pending.startedAt);
      const classifiedError = p.allPassed
        ? null
        : classifyPythonError(p.errorType, p.stderr);

      pending.resolve({
        ok: Boolean(p.ok),
        allPassed: Boolean(p.allPassed),
        stdout: p.stdout ?? '',
        stderr: p.stderr ?? '',
        errorType: classifiedError,
        errorMessage: p.errorMessage ?? null,
        errorLine: typeof p.errorLine === 'number' ? p.errorLine : null,
        testResults: Array.isArray(p.testResults)
          ? p.testResults
          : makeFailedTestResults(
              pending.testCases,
              p.errorMessage ?? 'Gagal menjalankan pengujian.'
            ),
        executionMs,
        timedOut: false,
      });
    }
  }

  private handleWorkerCrash(message: string): void {
    const pending = this.activeRun;
    this.activeRun = null;

    if (pending) {
      clearTimeout(pending.watchdogTimer);
      this.teardownWorker();
      this.setStatus('error');
      pending.resolve({
        ok: false,
        allPassed: false,
        stdout: '',
        stderr: message,
        errorType: 'RuntimeError',
        errorMessage: message,
        errorLine: null,
        testResults: makeFailedTestResults(pending.testCases, message),
        executionMs: Math.max(0, Date.now() - pending.startedAt),
        timedOut: false,
      });
      return;
    }

    this.lastInitError = message;
    this.teardownWorker();
    this.setStatus('error');
    this.finishInitPromise();
  }

  /**
   * Memulai inisialisasi Pyodide Web Worker di latar belakang secara idempoten.
   * Tidak pernah melempar unhandled rejection saat jaringan/CDN gagal.
   */
  prefetch(): Promise<void> {
    if (this.status === 'ready' && this.worker !== null) {
      return Promise.resolve();
    }

    if (this.initPromise !== null) {
      return this.initPromise;
    }

    // Jika sebelumnya gagal, bersihkan sisa worker lama sebelum mencoba ulang
    if (this.status === 'error') {
      this.teardownWorker();
    }

    this.lastInitError = null;
    this.setStatus('loading');

    let resolveInit!: () => void;
    const promise = new Promise<void>((resolve) => {
      resolveInit = resolve;
    });

    this.initPromise = promise;
    this.initResolve = resolveInit;

    try {
      const createdWorker = this.workerFactory();
      this.worker = createdWorker;
      createdWorker.addEventListener('message', this.boundOnMessage);
      createdWorker.addEventListener('error', this.boundOnError);

      this.initTimer = setTimeout(() => {
        this.lastInitError =
          'Waktu pemuatan runtime Python habis. Periksa koneksi internetmu lalu coba lagi.';
        this.teardownWorker();
        this.setStatus('error');
        this.finishInitPromise();
      }, this.initTimeoutMs);

      const initMsg: WorkerInboundMessage = {
        type: 'INIT',
        cdnUrl: this.cdnUrl,
        bootstrapScript: buildRunnerBootstrapScript(),
      };
      createdWorker.postMessage(initMsg);
    } catch (error: unknown) {
      this.lastInitError =
        error instanceof Error
          ? error.message
          : 'Gagal membuat Pyodide Web Worker.';
      this.teardownWorker();
      this.setStatus('error');
      this.finishInitPromise();
    }

    return promise;
  }

  /**
   * Menjalankan kode Python siswa beserta unit test cases di dalam Web Worker
   * dengan perlindungan Watchdog Timer 4 detik (anti infinite loop) dan auto-respawn.
   */
  async runCode(
    code: string,
    testCases: PythonTestCase[]
  ): Promise<PythonExecutionResult> {
    if (this.activeRun !== null) {
      const busyMsg =
        'Masih ada eksekusi kode yang sedang berjalan. Tunggu sebentar ya.';
      return {
        ok: false,
        allPassed: false,
        stdout: '',
        stderr: busyMsg,
        errorType: 'RuntimeError',
        errorMessage: busyMsg,
        errorLine: null,
        testResults: makeFailedTestResults(testCases, busyMsg),
        executionMs: 0,
        timedOut: false,
      };
    }

    if (this.status !== 'ready' || this.worker === null) {
      await this.prefetch();
    }

    if (this.status !== 'ready' || this.worker === null) {
      const initErr =
        this.lastInitError ??
        'Runtime Python belum berhasil dimuat. Periksa koneksi internet lalu coba jalankan ulang.';
      return {
        ok: false,
        allPassed: false,
        stdout: '',
        stderr: initErr,
        errorType: 'RuntimeError',
        errorMessage: initErr,
        errorLine: null,
        testResults: makeFailedTestResults(testCases, initErr),
        executionMs: 0,
        timedOut: false,
      };
    }

    const activeWorker = this.worker;
    this.runSequence += 1;
    const runId = `run_${this.runSequence}_${Date.now()}`;
    const startedAt = Date.now();
    this.setStatus('running');

    return new Promise<PythonExecutionResult>((resolve) => {
      const watchdogTimer = setTimeout(() => {
        if (!this.activeRun || this.activeRun.runId !== runId) {
          return;
        }

        const timedOutRun = this.activeRun;
        this.activeRun = null;

        // 1. Hentikan paksa thread WebAssembly yang terjebak infinite loop
        this.teardownWorker();
        this.setStatus('idle');

        // 2. Jadwalkan respawn worker baru di latar belakang agar percobaan berikutnya cepat
        void this.prefetch();

        // 3. Kembalikan hasil TimeoutError terstruktur & ramah siswa
        timedOutRun.resolve({
          ok: false,
          allPassed: false,
          stdout: '',
          stderr: `TimeoutError: ${INFINITE_LOOP_ERROR_MESSAGE}`,
          errorType: 'TimeoutError',
          errorMessage: INFINITE_LOOP_ERROR_MESSAGE,
          errorLine: null,
          testResults: makeFailedTestResults(
            timedOutRun.testCases,
            'TimeoutError: Melebihi batas waktu 4 detik'
          ),
          executionMs: this.executionTimeoutMs,
          timedOut: true,
        });
      }, this.executionTimeoutMs);

      this.activeRun = {
        runId,
        testCases,
        startedAt,
        watchdogTimer,
        resolve,
      };

      const runMsg: WorkerInboundMessage = {
        type: 'RUN',
        runId,
        code,
        testCases,
      };
      try {
        activeWorker.postMessage(runMsg);
      } catch (error: unknown) {
        clearTimeout(watchdogTimer);
        this.activeRun = null;
        this.teardownWorker();
        this.setStatus('error');
        const postErr =
          error instanceof Error
            ? error.message
            : 'Gagal mengirim kode ke Pyodide Web Worker.';
        resolve({
          ok: false,
          allPassed: false,
          stdout: '',
          stderr: postErr,
          errorType: 'RuntimeError',
          errorMessage: postErr,
          errorLine: null,
          testResults: makeFailedTestResults(testCases, postErr),
          executionMs: Math.max(0, Date.now() - startedAt),
          timedOut: false,
        });
      }
    });
  }

  /**
   * Membersihkan seluruh timer, memutus worker aktif, dan mereset state.
   */
  dispose(): void {
    if (this.activeRun !== null) {
      clearTimeout(this.activeRun.watchdogTimer);
      this.activeRun = null;
    }

    this.teardownWorker();
    this.finishInitPromise();
    this.lastInitError = null;
    this.setStatus('idle');
  }
}

let browserSingleton: PyodideRunnerClient | null = null;

/**
 * Mengembalikan singleton browser `PyodideRunnerClient` secara aman (tidak membuat worker di SSR).
 */
export function getPyodideRunner(): PyodideRunnerClient {
  if (!browserSingleton) {
    browserSingleton = new PyodideRunnerClient();
  }
  return browserSingleton;
}
