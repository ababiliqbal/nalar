import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET as getHealth } from '@/app/api/health/route';

const ORIGINAL_ENV = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  SESSION_SECRET: process.env.SESSION_SECRET,
  GEMINI_API_KEYS: process.env.GEMINI_API_KEYS,
};

function restoreEnv() {
  for (const [key, val] of Object.entries(ORIGINAL_ENV)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
}

describe('GET /api/health — Monitoring Kesiapan Server & Keamanan Output', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummyServiceRolePayload.dummySignature123';
    process.env.SESSION_SECRET =
      'super-secret-session-signing-key-32-chars-minimum-value';
    process.env.GEMINI_API_KEYS =
      'AIzaSyDummyTestKeyOne1234567890123456,AIzaSyDummyTestKeyTwo1234567890123456';
  });

  afterEach(() => {
    restoreEnv();
  });

  it('1. mengembalikan HTTP 200, status "ok", checks semua true, dan Cache-Control: no-store saat semua env valid', async () => {
    const res = await getHealth(new Request('http://localhost/api/health'));

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = (await res.json()) as {
      status: string;
      service: string;
      timestamp: string;
      checks: { supabase: boolean; session: boolean; gemini: boolean };
    };

    expect(body.status).toBe('ok');
    expect(body.service).toBe('nalar');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    expect(body.checks).toEqual({
      supabase: true,
      session: true,
      gemini: true,
    });
  });

  it('2. mengembalikan HTTP 503 dan status "degraded" jika GEMINI_API_KEYS kosong atau SESSION_SECRET < 32 karakter', async () => {
    process.env.GEMINI_API_KEYS = '';
    const missingGeminiRes = await getHealth(
      new Request('http://localhost/api/health')
    );

    expect(missingGeminiRes.status).toBe(503);
    const missingGeminiBody = (await missingGeminiRes.json()) as {
      status: string;
      checks: { supabase: boolean; session: boolean; gemini: boolean };
    };
    expect(missingGeminiBody.status).toBe('degraded');
    expect(missingGeminiBody.checks).toEqual({
      supabase: true,
      session: true,
      gemini: false,
    });

    process.env.GEMINI_API_KEYS = 'AIzaSyDummyTestKeyOne1234567890123456';
    process.env.SESSION_SECRET = 'terlalu-pendek';
    const weakSessionRes = await getHealth(
      new Request('http://localhost/api/health')
    );

    expect(weakSessionRes.status).toBe(503);
    const weakSessionBody = (await weakSessionRes.json()) as {
      status: string;
      checks: { supabase: boolean; session: boolean; gemini: boolean };
    };
    expect(weakSessionBody.status).toBe('degraded');
    expect(weakSessionBody.checks.session).toBe(false);
  });

  it('3. keamanan output: body JSON tidak pernah mengandung nilai rahasia env, URL database, maupun substring AIza', async () => {
    const res = await getHealth(new Request('http://localhost/api/health'));
    const rawBody = await res.text();

    expect(rawBody).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(rawBody).not.toContain('SESSION_SECRET');
    expect(rawBody).not.toContain('GEMINI_API_KEYS');
    expect(rawBody).not.toContain('AIza');
    expect(rawBody).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(rawBody).not.toContain('example-project.supabase.co');
    expect(rawBody).not.toContain('super-secret-session');
  });
});
