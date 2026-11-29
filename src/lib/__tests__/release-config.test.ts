import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import * as aiChatRoute from '@/app/api/ai/chat/route';
import * as aiHintRoute from '@/app/api/ai/hint/route';
import * as stageEvaluateRoute from '@/app/api/missions/[missionId]/[stage]/evaluate/route';
import * as codingSubmitRoute from '@/app/api/missions/[missionId]/coding/submit/route';

interface VercelConfig {
  $schema?: string;
  framework?: string;
  regions?: string[];
}

interface PackageJson {
  name?: string;
  version?: string;
}

interface AiRouteSegmentModule {
  runtime?: string;
  dynamic?: string;
  maxDuration?: number;
}

const ROOT_DIR = process.cwd();

describe('Release & Vercel Production Configuration (v1.0.0)', () => {
  it('vercel.json valid JSON, memakai framework nextjs, dan terkunci ke region sin1', () => {
    const vercelPath = path.join(ROOT_DIR, 'vercel.json');
    expect(fs.existsSync(vercelPath)).toBe(true);

    const raw = fs.readFileSync(vercelPath, 'utf-8');
    const parsed = JSON.parse(raw) as VercelConfig;

    expect(parsed.framework).toBe('nextjs');
    expect(parsed.regions).toEqual(['sin1']);
    expect(parsed.$schema).toBe('https://openapi.vercel.sh/vercel.json');
    expect(raw).not.toMatch(/AIza[0-9A-Za-z_-]{10,}|supabase\.co|SESSION_SECRET/i);
  });

  it('package.json memiliki baseline versi rilis SemVer 1.0.0', () => {
    const packagePath = path.join(ROOT_DIR, 'package.json');
    const raw = fs.readFileSync(packagePath, 'utf-8');
    const parsed = JSON.parse(raw) as PackageJson;

    expect(parsed.version).toBe('1.0.0');
  });

  it('keempat AI route handler mengekspor maxDuration aman (15..60) serta kompatibel Node.js dynamic Next.js 16 cacheComponents', () => {
    const nextConfigSource = fs.readFileSync(
      path.join(ROOT_DIR, 'next.config.ts'),
      'utf-8'
    );
    // cacheComponents: true pada Next.js 16 mengunci seluruh Route Handler ke Node.js runtime
    // dan eksekusi dinamis tanpa ekspor legacy `runtime` / `dynamic` (yang ditolak compiler Next 16)
    expect(nextConfigSource).toContain('cacheComponents: true');
    expect(nextConfigSource).toContain('poweredByHeader: false');

    const aiRoutes: ReadonlyArray<{
      label: string;
      mod: AiRouteSegmentModule;
      expectedMaxDuration: number;
    }> = [
      {
        label: 'POST /api/ai/chat',
        mod: aiChatRoute,
        expectedMaxDuration: 30,
      },
      {
        label: 'POST /api/ai/hint',
        mod: aiHintRoute,
        expectedMaxDuration: 20,
      },
      {
        label: 'POST /api/missions/[missionId]/[stage]/evaluate',
        mod: stageEvaluateRoute,
        expectedMaxDuration: 30,
      },
      {
        label: 'POST /api/missions/[missionId]/coding/submit',
        mod: codingSubmitRoute,
        expectedMaxDuration: 30,
      },
    ];

    for (const entry of aiRoutes) {
      // Tidak boleh menggunakan deprecated Edge runtime atau segment config yang ditolak cacheComponents
      expect(entry.mod.runtime, `${entry.label} runtime tidak boleh edge`).not.toBe(
        'edge'
      );
      expect(
        entry.mod.runtime,
        `${entry.label} runtime (default Node.js via cacheComponents)`
      ).toBeUndefined();
      expect(
        entry.mod.dynamic,
        `${entry.label} dynamic (dinamis default via cacheComponents)`
      ).toBeUndefined();

      expect(
        typeof entry.mod.maxDuration,
        `${entry.label} maxDuration type`
      ).toBe('number');
      expect(
        Number.isInteger(entry.mod.maxDuration),
        `${entry.label} maxDuration integer`
      ).toBe(true);
      expect(
        entry.mod.maxDuration,
        `${entry.label} maxDuration min`
      ).toBeGreaterThanOrEqual(15);
      expect(
        entry.mod.maxDuration,
        `${entry.label} maxDuration max`
      ).toBeLessThanOrEqual(60);
      expect(entry.mod.maxDuration, `${entry.label} exact maxDuration`).toBe(
        entry.expectedMaxDuration
      );
    }
  });

  it('SSE route /api/ai/chat menyertakan header anti-buffering X-Accel-Buffering: no', () => {
    const chatRoutePath = path.join(
      ROOT_DIR,
      'src',
      'app',
      'api',
      'ai',
      'chat',
      'route.ts'
    );
    const source = fs.readFileSync(chatRoutePath, 'utf-8');

    expect(source).toContain("'Content-Type': 'text/event-stream; charset=utf-8'");
    expect(source).toContain("'Cache-Control': 'no-cache, no-transform'");
    expect(source).toContain("'X-Accel-Buffering': 'no'");
  });
});
