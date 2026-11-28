import type { PythonErrorType } from '@/lib/pyodide/types';

const CANONICAL_ERROR_TYPES: readonly Exclude<PythonErrorType, null>[] = [
  'IndentationError',
  'SyntaxError',
  'NameError',
  'TypeError',
  'ValueError',
  'IndexError',
  'ZeroDivisionError',
  'AssertionError',
  'TimeoutError',
  'RuntimeError',
];

const CANONICAL_ERROR_SET = new Set<string>(CANONICAL_ERROR_TYPES);

/**
 * Memetakan nama exception Python dan/atau stderr ke tipe PythonErrorType kanonik.
 */
export function classifyPythonError(
  errorName: string | null,
  stderr: string
): PythonErrorType {
  const trimmedName = errorName?.trim() ?? '';

  if (trimmedName.length > 0) {
    if (trimmedName === 'TabError') {
      return 'IndentationError';
    }
    if (CANONICAL_ERROR_SET.has(trimmedName)) {
      return trimmedName as Exclude<PythonErrorType, null>;
    }
  }

  const trimmedStderr = stderr.trim();
  if (trimmedStderr.length > 0) {
    if (/\bTabError\b/.test(trimmedStderr)) {
      return 'IndentationError';
    }
    for (const candidate of CANONICAL_ERROR_TYPES) {
      const pattern = new RegExp(`\\b${candidate}\\b`);
      if (pattern.test(trimmedStderr)) {
        return candidate;
      }
    }
  }

  if (trimmedName.length > 0 || trimmedStderr.length > 0) {
    return 'RuntimeError';
  }

  return null;
}

/**
 * Membangun skrip Python internal yang dieksekusi sekali saat inisialisasi Pyodide Worker.
 * Menyediakan:
 * - BoundedStream (batas keras 16.384 karakter)
 * - Safe builtins anti-input()
 * - `_nalar_run_submission(student_code, test_cases_json)` yang terisolasi dan deterministik.
 */
export function buildRunnerBootstrapScript(): string {
  return `
import builtins
import json
import sys
import traceback

_NALAR_MAX_STREAM_CHARS = 16384
_NALAR_TRUNCATION_NOTICE = "\\n...[output dipotong karena terlalu panjang]"


class _NalarBoundedStream:
    def __init__(self, limit=_NALAR_MAX_STREAM_CHARS):
        self._limit = limit
        self._chunks = []
        self._length = 0
        self._truncated = False

    def write(self, data):
        text = str(data)
        if not text:
            return 0
        if self._truncated:
            return len(text)
        remaining = self._limit - self._length
        if len(text) <= remaining:
            self._chunks.append(text)
            self._length += len(text)
        else:
            if remaining > 0:
                self._chunks.append(text[:remaining])
                self._length += remaining
            self._chunks.append(_NALAR_TRUNCATION_NOTICE)
            self._truncated = True
        return len(text)

    def flush(self):
        return None

    def getvalue(self):
        return "".join(self._chunks)


def _nalar_blocked_input(*_args, **_kwargs):
    raise RuntimeError(
        "Fungsi input() tidak perlu dipakai. Langsung gunakan parameter fungsi yang sudah tersedia."
    )


def _nalar_make_safe_builtins():
    safe = dict(builtins.__dict__)
    safe["input"] = _nalar_blocked_input
    return safe


def _nalar_extract_error_line(exc):
    if isinstance(exc, SyntaxError):
        if getattr(exc, "filename", None) == "<solusi_siswa>" and isinstance(exc.lineno, int):
            return exc.lineno
        if isinstance(getattr(exc, "lineno", None), int):
            return exc.lineno
    tb = getattr(exc, "__traceback__", None)
    if tb is not None:
        frames = traceback.extract_tb(tb)
        for frame in reversed(frames):
            if frame.filename == "<solusi_siswa>":
                return frame.lineno
    return None


def _nalar_format_compact_traceback(exc):
    tb_lines = traceback.format_exception(type(exc), exc, exc.__traceback__)
    return "".join(tb_lines).strip()


def _nalar_run_submission(student_code, test_cases_json):
    test_cases = json.loads(test_cases_json)
    stdout_stream = _NalarBoundedStream()
    stderr_stream = _NalarBoundedStream()

    orig_stdout = sys.stdout
    orig_stderr = sys.stderr

    error_type = None
    error_message = None
    error_line = None
    test_results = []

    try:
        sys.stdout = stdout_stream
        sys.stderr = stderr_stream

        ns = {
            "__name__": "__main__",
            "__builtins__": _nalar_make_safe_builtins(),
        }

        try:
            compiled = compile(student_code, "<solusi_siswa>", "exec")
            exec(compiled, ns)
        except BaseException as exc:
            error_type = type(exc).__name__
            error_message = str(exc) or error_type
            error_line = _nalar_extract_error_line(exc)
            stderr_stream.write(_nalar_format_compact_traceback(exc))

            for tc in test_cases:
                test_results.append({
                    "id": tc["id"],
                    "label": tc["label"],
                    "isEdgeCase": bool(tc.get("isEdgeCase", False)),
                    "passed": False,
                    "errorMessage": f"{error_type}: {error_message}",
                })

            return json.dumps({
                "ok": False,
                "allPassed": False,
                "stdout": stdout_stream.getvalue(),
                "stderr": stderr_stream.getvalue(),
                "errorType": error_type,
                "errorMessage": error_message,
                "errorLine": error_line,
                "testResults": test_results,
            })

        for tc in test_cases:
            try:
                tc_compiled = compile(tc["harnessCode"], "<pengujian>", "exec")
                exec(tc_compiled, ns)
                test_results.append({
                    "id": tc["id"],
                    "label": tc["label"],
                    "isEdgeCase": bool(tc.get("isEdgeCase", False)),
                    "passed": True,
                    "errorMessage": None,
                })
            except BaseException as tc_exc:
                tc_err_type = type(tc_exc).__name__
                tc_err_msg = str(tc_exc) or tc_err_type
                if error_type is None:
                    error_type = tc_err_type
                    error_message = tc_err_msg
                    error_line = _nalar_extract_error_line(tc_exc)
                    stderr_stream.write(f"{tc_err_type}: {tc_err_msg}\\n")
                test_results.append({
                    "id": tc["id"],
                    "label": tc["label"],
                    "isEdgeCase": bool(tc.get("isEdgeCase", False)),
                    "passed": False,
                    "errorMessage": tc_err_msg,
                })

        all_passed = len(test_results) > 0 and all(item["passed"] for item in test_results)

        return json.dumps({
            "ok": all_passed,
            "allPassed": all_passed,
            "stdout": stdout_stream.getvalue(),
            "stderr": stderr_stream.getvalue(),
            "errorType": None if all_passed else error_type,
            "errorMessage": None if all_passed else error_message,
            "errorLine": None if all_passed else error_line,
            "testResults": test_results,
        })
    finally:
        sys.stdout = orig_stdout
        sys.stderr = orig_stderr
`.trim();
}
