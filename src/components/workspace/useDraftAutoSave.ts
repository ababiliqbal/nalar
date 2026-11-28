'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { MissionId } from '@/lib/missions/workspace-helpers';
import type { MissionStage } from '@/lib/types/domain';

export type DraftSyncStatus = 'idle' | 'local' | 'saving' | 'saved' | 'error';

export interface UseDraftAutoSaveOptions {
  studentId: string;
  missionId: MissionId;
  stage: MissionStage;
  initialServerDraft: string;
  initialServerUpdatedAt: string | null;
}

export interface UseDraftAutoSaveReturn {
  text: string;
  setText: (nextValue: string) => void;
  syncStatus: DraftSyncStatus;
  syncNow: (options?: { keepalive?: boolean }) => Promise<boolean>;
}

interface StoredLocalDraft {
  contentText: string;
  updatedAt: string;
}

const SERVER_SYNC_INTERVAL_MS = 15_000;

function buildStorageKey(
  studentId: string,
  missionId: MissionId,
  stage: MissionStage
): string {
  return `nalar_draft:${studentId}:${missionId}:${stage}`;
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) {
    return 0;
  }
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function writeLocalDraft(
  storageKey: string,
  contentText: string,
  updatedAt: string
): void {
  try {
    const payload: StoredLocalDraft = { contentText, updatedAt };
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Abaikan jika kuota localStorage penuh atau browser membatasi storage
  }
}

export function useDraftAutoSave({
  studentId,
  missionId,
  stage,
  initialServerDraft,
  initialServerUpdatedAt,
}: UseDraftAutoSaveOptions): UseDraftAutoSaveReturn {
  const storageKey = buildStorageKey(studentId, missionId, stage);

  // Mulai dengan nilai server agar 100% bebas React hydration mismatch
  const [text, setTextState] = useState<string>(initialServerDraft);
  const [syncStatus, setSyncStatus] = useState<DraftSyncStatus>(
    initialServerDraft.length > 0 ? 'saved' : 'idle'
  );

  const textRef = useRef<string>(initialServerDraft);
  const isDirtyRef = useRef<boolean>(false);
  const isSyncingRef = useRef<boolean>(false);

  // Saat mount (client-only): pulihkan draf lokal jika lebih baru dari server
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw) as Partial<StoredLocalDraft>;
      if (typeof parsed.contentText !== 'string') {
        return;
      }

      const localText = parsed.contentText;
      const localTs = parseTimestamp(parsed.updatedAt);
      const serverTs = parseTimestamp(initialServerUpdatedAt);

      if (
        localText.trim().length > 0 &&
        localText !== initialServerDraft &&
        (serverTs === 0 || localTs > serverTs)
      ) {
        textRef.current = localText;
        isDirtyRef.current = true;
        const applyTimer = window.setTimeout(() => {
          setTextState(localText);
          setSyncStatus('local');
        }, 0);
        return () => window.clearTimeout(applyTimer);
      }
    } catch {
      // Abaikan JSON rusak di localStorage
    }
    return undefined;
  }, [storageKey, initialServerDraft, initialServerUpdatedAt]);

  const setText = useCallback(
    (nextValue: string) => {
      textRef.current = nextValue;
      isDirtyRef.current = true;
      setTextState(nextValue);
      setSyncStatus('local');
      writeLocalDraft(storageKey, nextValue, new Date().toISOString());
    },
    [storageKey]
  );

  const syncNow = useCallback(
    async (options?: { keepalive?: boolean }): Promise<boolean> => {
      if (!isDirtyRef.current) {
        return true;
      }

      if (isSyncingRef.current && !options?.keepalive) {
        return false;
      }

      const snapshotText = textRef.current;
      isSyncingRef.current = true;
      if (!options?.keepalive) {
        setSyncStatus('saving');
      }

      try {
        const response = await fetch(
          `/api/missions/${missionId}/${stage}/draft`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ contentText: snapshotText }),
            keepalive: Boolean(options?.keepalive),
          }
        );

        if (!response.ok) {
          if (!options?.keepalive) {
            setSyncStatus('error');
          }
          return false;
        }

        const data = (await response.json()) as { savedAt?: string };
        const savedAt = data.savedAt ?? new Date().toISOString();

        if (textRef.current === snapshotText) {
          isDirtyRef.current = false;
          writeLocalDraft(storageKey, snapshotText, savedAt);
          if (!options?.keepalive) {
            setSyncStatus('saved');
          }
        }
        return true;
      } catch {
        if (!options?.keepalive) {
          setSyncStatus('error');
        }
        return false;
      } finally {
        isSyncingRef.current = false;
      }
    },
    [missionId, stage, storageKey]
  );

  // Sinkronisasi periodik setiap 15 detik + saat tab disembunyikan (visibilitychange)
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (isDirtyRef.current) {
        void syncNow();
      }
    }, SERVER_SYNC_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && isDirtyRef.current) {
        void syncNow({ keepalive: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [syncNow]);

  return {
    text,
    setText,
    syncStatus,
    syncNow,
  };
}
