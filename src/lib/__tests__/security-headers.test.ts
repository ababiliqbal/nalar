import { describe, expect, it } from 'vitest';

import {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  buildWorkerCacheHeaders,
} from '@/lib/security/headers';

describe('security/headers.ts — CSP & HTTP Security Headers Nalar', () => {
  it('1. Production CSP memuat wasm-unsafe-eval, jsDelivr, worker-src, frame-ancestors none, upgrade-insecure-requests, dan DILARANG memuat unsafe-eval', () => {
    const prodCsp = buildContentSecurityPolicy(false);

    expect(prodCsp).toContain("default-src 'self'");
    expect(prodCsp).toContain("base-uri 'self'");
    expect(prodCsp).toContain("form-action 'self'");
    expect(prodCsp).toContain("frame-ancestors 'none'");
    expect(prodCsp).toContain("object-src 'none'");
    expect(prodCsp).toContain("img-src 'self' data: blob:");
    expect(prodCsp).toContain("font-src 'self' data: https://fonts.gstatic.com");
    expect(prodCsp).toContain(
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"
    );
    expect(prodCsp).toContain("'wasm-unsafe-eval'");
    expect(prodCsp).toContain('https://cdn.jsdelivr.net');
    expect(prodCsp).toContain("worker-src 'self' blob:");
    expect(prodCsp).toContain("connect-src 'self' https://cdn.jsdelivr.net");
    expect(prodCsp).toContain('upgrade-insecure-requests');

    // Guardrail keras: produksi tidak boleh mengandung 'unsafe-eval' atau ws:/wss: atau connect-src *
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).not.toContain('ws:');
    expect(prodCsp).not.toContain('connect-src *');
  });

  it('2. Development CSP mengizinkan unsafe-eval dan ws:/wss: untuk Next.js Fast Refresh & HMR tanpa upgrade-insecure-requests', () => {
    const devCsp = buildContentSecurityPolicy(true);

    expect(devCsp).toContain("'unsafe-eval'");
    expect(devCsp).toContain("'wasm-unsafe-eval'");
    expect(devCsp).toContain('ws: wss:');
    expect(devCsp).not.toContain('upgrade-insecure-requests');
  });

  it('3. buildSecurityHeaders(false) memuat seluruh 6 header keamanan produksi (termasuk HSTS) dan buildSecurityHeaders(true) mengecualikan HSTS', () => {
    const prodHeaders = buildSecurityHeaders(false);
    const prodMap = new Map(prodHeaders.map((h) => [h.key, h.value]));

    expect(prodMap.get('Content-Security-Policy')).toBe(
      buildContentSecurityPolicy(false)
    );
    expect(prodMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(prodMap.get('X-Frame-Options')).toBe('DENY');
    expect(prodMap.get('Referrer-Policy')).toBe(
      'strict-origin-when-cross-origin'
    );
    expect(prodMap.get('Permissions-Policy')).toBe(
      'camera=(), microphone=(), geolocation=(), browsing-topics=()'
    );
    expect(prodMap.get('Strict-Transport-Security')).toBe(
      'max-age=31536000; includeSubDomains'
    );

    const devHeaders = buildSecurityHeaders(true);
    const devKeys = devHeaders.map((h) => h.key);
    expect(devKeys).toContain('Content-Security-Policy');
    expect(devKeys).toContain('X-Content-Type-Options');
    expect(devKeys).toContain('X-Frame-Options');
    expect(devKeys).toContain('Referrer-Policy');
    expect(devKeys).toContain('Permissions-Policy');
    expect(devKeys).not.toContain('Strict-Transport-Security');
  });

  it('4. buildWorkerCacheHeaders menyediakan Cache-Control aman untuk /workers/:path*', () => {
    expect(buildWorkerCacheHeaders()).toEqual([
      {
        key: 'Cache-Control',
        value: 'public, max-age=3600',
      },
    ]);
  });
});
