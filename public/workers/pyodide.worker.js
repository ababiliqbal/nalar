'use strict';

/**
 * Dedicated Classic Web Worker untuk eksekusi Python CPython WebAssembly (Pyodide).
 * Dijalankan terisolasi di luar Main Thread browser sehingga infinite loop dapat dihentikan paksa via worker.terminate().
 */

let pyodideInstance = null;
let engineStatus = 'idle';

function normalizeCdnUrl(url) {
  if (typeof url !== 'string' || url.trim().length === 0) {
    return 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
  }
  const trimmed = url.trim();
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

async function handleInit(message) {
  if (engineStatus === 'ready' && pyodideInstance) {
    self.postMessage({ type: 'READY' });
    return;
  }

  if (engineStatus === 'loading') {
    return;
  }

  engineStatus = 'loading';
  self.postMessage({ type: 'STATUS', status: 'loading' });

  try {
    const cdnUrl = normalizeCdnUrl(message.cdnUrl);
    if (typeof self.loadPyodide !== 'function') {
      self.importScripts(`${cdnUrl}pyodide.js`);
    }

    pyodideInstance = await self.loadPyodide({
      indexURL: cdnUrl,
    });

    pyodideInstance.runPython(message.bootstrapScript);

    engineStatus = 'ready';
    self.postMessage({ type: 'READY' });
  } catch (err) {
    pyodideInstance = null;
    engineStatus = 'error';
    const safeMessage =
      err && typeof err.message === 'string' && err.message.length > 0
        ? err.message
        : 'Gagal memuat runtime Pyodide dari CDN.';
    self.postMessage({ type: 'INIT_ERROR', message: safeMessage });
  }
}

function handleRun(message) {
  const { runId, code, testCases } = message;
  const safeTestCases = Array.isArray(testCases) ? testCases : [];

  if (engineStatus !== 'ready' || !pyodideInstance) {
    self.postMessage({
      type: 'RESULT',
      runId,
      payload: {
        ok: false,
        allPassed: false,
        stdout: '',
        stderr: 'Runtime Python belum siap dijalankan.',
        errorType: 'RuntimeError',
        errorMessage: 'Runtime Python belum siap dijalankan.',
        errorLine: null,
        testResults: safeTestCases.map((tc) => ({
          id: tc.id,
          label: tc.label,
          isEdgeCase: Boolean(tc.isEdgeCase),
          passed: false,
          errorMessage: 'Runtime Python belum siap.',
        })),
      },
    });
    return;
  }

  try {
    // Lewatkan kode siswa via pyodide.globals.set (ANTI string interpolation)
    pyodideInstance.globals.set('_nalar_student_code', String(code ?? ''));
    pyodideInstance.globals.set(
      '_nalar_test_cases_json',
      JSON.stringify(safeTestCases)
    );

    const rawResultJson = pyodideInstance.runPython(
      '_nalar_run_submission(_nalar_student_code, _nalar_test_cases_json)'
    );

    const payload = JSON.parse(String(rawResultJson));
    self.postMessage({
      type: 'RESULT',
      runId,
      payload,
    });
  } catch (err) {
    const errMsg =
      err && typeof err.message === 'string' && err.message.length > 0
        ? err.message
        : 'Terjadi kesalahan internal saat mengeksekusi Python.';
    self.postMessage({
      type: 'RESULT',
      runId,
      payload: {
        ok: false,
        allPassed: false,
        stdout: '',
        stderr: errMsg,
        errorType: 'RuntimeError',
        errorMessage: errMsg,
        errorLine: null,
        testResults: safeTestCases.map((tc) => ({
          id: tc.id,
          label: tc.label,
          isEdgeCase: Boolean(tc.isEdgeCase),
          passed: false,
          errorMessage: errMsg,
        })),
      },
    });
  } finally {
    try {
      pyodideInstance.globals.delete('_nalar_student_code');
      pyodideInstance.globals.delete('_nalar_test_cases_json');
    } catch {
      // Abaikan error pembersihan globals
    }
  }
}

self.addEventListener('message', (event) => {
  const message = event && event.data ? event.data : null;
  if (!message || typeof message.type !== 'string') {
    return;
  }

  if (message.type === 'INIT') {
    void handleInit(message);
    return;
  }

  if (message.type === 'RUN') {
    handleRun(message);
  }
});
