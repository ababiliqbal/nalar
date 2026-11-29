import type { NextConfig } from 'next';

import {
  buildSecurityHeaders,
  buildWorkerCacheHeaders,
} from './src/lib/security/headers';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';
    return [
      {
        source: '/(.*)',
        headers: buildSecurityHeaders(isDev).map((header) => ({
          key: header.key,
          value: header.value,
        })),
      },
      {
        source: '/workers/:path*',
        headers: buildWorkerCacheHeaders().map((header) => ({
          key: header.key,
          value: header.value,
        })),
      },
    ];
  },
};

export default nextConfig;
