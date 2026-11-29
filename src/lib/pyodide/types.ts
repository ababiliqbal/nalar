import type { PythonTestCase } from '@/lib/types/domain';

export type PyodideEngineStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'running'
  | 'error';

export type PythonErrorType =
  | 'SyntaxError'
  | 'IndentationError'
  | 'NameError'
  | 'TypeError'
  | 'ValueError'
  | 'IndexError'
  | 'ZeroDivisionError'
  | 'AssertionError'
  | 'TimeoutError'
  | 'RuntimeError'
  | null;

export interface PythonTestCaseResult {
  id: string;
  label: string;
  isEdgeCase: boolean;
  passed: boolean;
  errorMessage: string | null;
}

export interface PythonExecutionResult {
  ok: boolean;
  allPassed: boolean;
  stdout: string;
  stderr: string;
  errorType: PythonErrorType;
  errorMessage: string | null;
  errorLine: number | null;
  testResults: PythonTestCaseResult[];
  executionMs: number;
  timedOut: boolean;
}

export interface PythonWorkerResultPayload {
  ok: boolean;
  allPassed: boolean;
  stdout: string;
  stderr: string;
  errorType: string | null;
  errorMessage: string | null;
  errorLine: number | null;
  testResults: PythonTestCaseResult[];
}

export type WorkerInboundMessage =
  | {
      type: 'INIT';
      cdnUrl: string;
      bootstrapScript: string;
    }
  | {
      type: 'RUN';
      runId: string;
      code: string;
      testCases: PythonTestCase[];
    };

export type WorkerOutboundMessage =
  | {
      type: 'STATUS';
      status: PyodideEngineStatus;
    }
  | {
      type: 'READY';
    }
  | {
      type: 'INIT_ERROR';
      message: string;
    }
  | {
      type: 'RESULT';
      runId: string;
      payload: PythonWorkerResultPayload;
    };

export interface WorkerMessageEventLike<T = unknown> {
  data: T;
}

export interface WorkerErrorEventLike {
  message?: string;
}

export type WorkerEventListener = (
  event: WorkerMessageEventLike | WorkerErrorEventLike
) => void;

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(
    type: 'message' | 'error',
    listener: WorkerEventListener
  ): void;
  removeEventListener(
    type: 'message' | 'error',
    listener: WorkerEventListener
  ): void;
}
