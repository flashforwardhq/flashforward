// The dashboard, built by Next.js (React). `next build` writes a static site to frontend/out, which the FlashForward
// server serves on :4390 next to the API: one process, nothing of Next runs at use time. While working on screens,
// `next dev` runs on :4391 and passes the server's paths (/api, /media, /file, /health) through to :4390.
import { join } from 'node:path';
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const ROOT = join(import.meta.dirname, '..');
const API = `http://localhost:${process.env.FF_PORT || 4390}`;
export default (phase: string): NextConfig => {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    // Static export for the build; in development the server's paths are passed through instead.
    ...(dev ? {} : { output: 'export' as const }),
    // The dashboard imports code outside this folder: modules' pages in modules/<id>/.
    turbopack: { root: ROOT },
    outputFileTracingRoot: ROOT,
    images: { unoptimized: true },
    devIndicators: false,
    // In dev mode, raise Next's default 30s rewrite proxyTimeout so long agent turns (e.g. profile_chat) don't ECONNRESET.
    ...(dev ? {
      experimental: { proxyTimeout: 300_000 },
      async rewrites() { return ['/api/:path*', '/media/:path*', '/file', '/health'].map((source) => ({ source, destination: `${API}${source}` })); },
    } : {}),
  };
};
