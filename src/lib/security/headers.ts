export interface SecurityHeaderEntry {
  readonly key: string;
  readonly value: string;
}

/**
 * Membangun Content-Security-Policy (CSP) ketat yang kompatibel penuh dengan
 * Next.js App Router, CodeMirror 6, Google Fonts, dan Pyodide WebAssembly Worker.
 * - Mode produksi: DILARANG menyertakan `'unsafe-eval'`, menyertakan `upgrade-insecure-requests`.
 * - Mode development: mengizinkan `'unsafe-eval'` dan `ws: wss:` khusus untuk Next.js Fast Refresh / HMR.
 */
export function buildContentSecurityPolicy(isDev: boolean): string {
  const scriptSrcParts = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "'wasm-unsafe-eval'",
    'https://cdn.jsdelivr.net',
  ];

  const connectSrcParts = [
    "'self'",
    'https://cdn.jsdelivr.net',
    ...(isDev ? ['ws:', 'wss:'] : []),
  ];

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data: blob:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `script-src ${scriptSrcParts.join(' ')}`,
    "worker-src 'self' blob:",
    `connect-src ${connectSrcParts.join(' ')}`,
    ...(!isDev ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}

/**
 * Membangun daftar HTTP Security Headers untuk seluruh rute `/(.*)`.
 */
export function buildSecurityHeaders(isDev: boolean): SecurityHeaderEntry[] {
  const headers: SecurityHeaderEntry[] = [
    {
      key: 'Content-Security-Policy',
      value: buildContentSecurityPolicy(isDev),
    },
    {
      key: 'X-Content-Type-Options',
      value: 'nosniff',
    },
    {
      key: 'X-Frame-Options',
      value: 'DENY',
    },
    {
      key: 'Referrer-Policy',
      value: 'strict-origin-when-cross-origin',
    },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    },
  ];

  if (!isDev) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}

/**
 * Header caching aman untuk aset Web Worker di `/workers/:path*`.
 */
export function buildWorkerCacheHeaders(): SecurityHeaderEntry[] {
  return [
    {
      key: 'Cache-Control',
      value: 'public, max-age=3600',
    },
  ];
}
