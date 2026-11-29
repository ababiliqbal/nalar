import { NextResponse } from 'next/server';

import { parseApiKeys } from '@/lib/ai/gemini-pool';

/**
 * Endpoint Health Check ringan (< 20ms, tanpa memanggil Gemini API atau query DB berat).
 * Pada Next.js 16 dengan `cacheComponents: true`, pembacaan properti `request` dan
 * `new Date()` memastikan handler selalu dijalankan secara dinamis (request-time),
 * disertai `Cache-Control: no-store`.
 */
export async function GET(request?: Request): Promise<NextResponse> {
  // Membaca request.url secara non-invasif agar Next.js menandai route sebagai dynamic
  void request?.url;

  const supabaseConfigured = Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );

  const sessionConfigured = Boolean(
    process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 32
  );

  let geminiConfigured = false;
  try {
    geminiConfigured = parseApiKeys(process.env.GEMINI_API_KEYS).length > 0;
  } catch {
    geminiConfigured = false;
  }

  const allHealthy =
    supabaseConfigured && sessionConfigured && geminiConfigured;

  return NextResponse.json(
    {
      status: allHealthy ? 'ok' : 'degraded',
      service: 'nalar',
      timestamp: new Date().toISOString(),
      checks: {
        supabase: supabaseConfigured,
        session: sessionConfigured,
        gemini: geminiConfigured,
      },
    },
    {
      status: allHealthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
