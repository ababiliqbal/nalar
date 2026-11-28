'use client';

import { useEffect, useRef, useState } from 'react';

import {
  HINT_IDLE_MS,
  shouldTriggerAutoHint,
} from '@/lib/ai/hint-guard';
import type { MissionId } from '@/lib/missions/workspace-helpers';
import type { MissionStage } from '@/lib/types/domain';

export type AutoHintStatus = 'idle' | 'loading' | 'ready';

export interface UseAutoHintOptions {
  missionId: MissionId;
  stage: MissionStage;
  text: string;
  enabled: boolean;
}

export interface UseAutoHintReturn {
  hint: string | null;
  source: 'ai' | 'fallback' | null;
  status: AutoHintStatus;
}

interface AutoHintApiResponse {
  hint?: string;
  source?: 'ai' | 'fallback';
}

export function useAutoHint({
  missionId,
  stage,
  text,
  enabled,
}: UseAutoHintOptions): UseAutoHintReturn {
  const [hint, setHint] = useState<string | null>(null);
  const [source, setSource] = useState<'ai' | 'fallback' | null>(null);
  const [status, setStatus] = useState<AutoHintStatus>('idle');

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSentTextRef = useRef<string | null>(null);
  const lastSentHashRef = useRef<number | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const hasHintRef = useRef<boolean>(false);

  useEffect(() => {
    // 1. Batalkan request in-flight setiap kali siswa kembali mengetik atau tahap berubah
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (!enabled) {
      return undefined;
    }

    // 2. Jadwalkan debounce idle 12.000 ms (Algoritma 2 SDD)
    const timerId = window.setTimeout(() => {
      const decision = shouldTriggerAutoHint({
        text,
        lastSentText: lastSentTextRef.current,
        lastSentHash: lastSentHashRef.current,
        lastSentAt: lastSentAtRef.current,
        now: Date.now(),
      });

      if (!decision.allowed || decision.currentHash === undefined) {
        return;
      }

      const trimmedText = text.trim();
      const targetHash = decision.currentHash;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setStatus('loading');

      void (async () => {
        try {
          const response = await fetch('/api/ai/hint', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              missionId,
              stage,
              currentInputText: trimmedText,
            }),
            signal: controller.signal,
          });

          if (!response.ok) {
            setStatus(hasHintRef.current ? 'ready' : 'idle');
            return;
          }

          const data = (await response.json()) as AutoHintApiResponse;
          if (typeof data.hint === 'string' && data.hint.trim().length > 0) {
            lastSentTextRef.current = trimmedText;
            lastSentHashRef.current = targetHash;
            lastSentAtRef.current = Date.now();
            hasHintRef.current = true;

            setHint(data.hint.trim());
            setSource(data.source === 'fallback' ? 'fallback' : 'ai');
            setStatus('ready');
          } else {
            setStatus(hasHintRef.current ? 'ready' : 'idle');
          }
        } catch (error: unknown) {
          // Abaikan AbortError secara senyap saat dibatalkan oleh keystroke baru
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }
          setStatus(hasHintRef.current ? 'ready' : 'idle');
        } finally {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
        }
      })();
    }, HINT_IDLE_MS);

    return () => {
      window.clearTimeout(timerId);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [missionId, stage, text, enabled]);

  return {
    hint,
    source,
    status,
  };
}
