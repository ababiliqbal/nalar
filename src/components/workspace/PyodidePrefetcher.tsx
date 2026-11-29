'use client';

import { useEffect } from 'react';

import { getPyodideRunner } from '@/lib/pyodide/pyodide-client';
import type { MissionStage } from '@/lib/types/domain';

export interface PyodidePrefetcherProps {
  stage: MissionStage;
}

/**
 * Komponen non-visual untuk memulai background prefetch aset Pyodide WASM
 * HANYA mulai Tahap 3 (`evaluation`) dan Tahap 4 (`coding`) sesuai SRS NFR-Perf.
 * Nol byte Pyodide dimuat pada Landing, Pretest, Dashboard, Tahap 1, maupun Tahap 2.
 */
export function PyodidePrefetcher({ stage }: PyodidePrefetcherProps) {
  useEffect(() => {
    if (stage !== 'evaluation' && stage !== 'coding') {
      return undefined;
    }

    const triggerPrefetch = () => {
      void getPyodideRunner().prefetch();
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(triggerPrefetch, {
        timeout: 1500,
      });
      return () => {
        if (typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(idleId);
        }
      };
    }

    const timeoutId = window.setTimeout(triggerPrefetch, 800);
    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [stage]);

  return null;
}
