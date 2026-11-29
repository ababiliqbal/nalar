export type SseChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

export interface SseBufferParser {
  push(chunkText: string): SseChatEvent[];
  flush(): SseChatEvent[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseSseFrame(rawFrame: string): SseChatEvent | null {
  const lines = rawFrame.split('\n');
  const dataLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (line.length === 0 || line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('data:')) {
      const payload = line.slice(5);
      dataLines.push(payload.startsWith(' ') ? payload.slice(1) : payload);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const rawJson = dataLines.join('\n').trim();
  if (rawJson.length === 0) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  if (typeof parsed.delta === 'string') {
    return { type: 'delta', text: parsed.delta };
  }

  if (parsed.done === true) {
    return { type: 'done' };
  }

  if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
    return { type: 'error', message: parsed.error };
  }

  return null;
}

/**
 * Parser buffer SSE murni yang aman menangani potongan chunk JSON terpecah,
 * beberapa event menempel dalam satu chunk, CRLF (\r\n\r\n), dan baris rusak.
 */
export function createSseBufferParser(): SseBufferParser {
  let buffer = '';

  return {
    push(chunkText: string): SseChatEvent[] {
      if (chunkText.length === 0) {
        return [];
      }

      buffer = `${buffer}${chunkText}`.replace(/\r\n/g, '\n');

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      const events: SseChatEvent[] = [];
      for (const frame of frames) {
        const event = parseSseFrame(frame);
        if (event !== null) {
          events.push(event);
        }
      }

      return events;
    },

    flush(): SseChatEvent[] {
      const normalized = buffer.replace(/\r\n/g, '\n');
      buffer = '';

      if (normalized.trim().length === 0) {
        return [];
      }

      const event = parseSseFrame(normalized);
      return event !== null ? [event] : [];
    },
  };
}
