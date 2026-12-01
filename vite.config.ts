import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { PAGES_BASE } from './scripts/pages-base.mjs';

/** The commit being built, for `src/lib/buildInfo.ts` and `deploy.txt`. */
function buildId(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'dev';
  }
}

// Development and ordinary builds are served from the domain root. The
// `pages` mode is for GitHub Pages, which publishes this repository as a
// project site under /Guidebook/, so assets and the router need that prefix.
// The prefix lives in scripts/pages-base.mjs because the post-build check
// reads the same value.
export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? PAGES_BASE : '/',
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // React and the router change far less often than the app does, so they
        // get their own chunk: a new deploy then re-downloads only the app code,
        // and each chunk stays under Vite's 500 kB single-bundle warning.
        manualChunks: { vendor: ['react', 'react-dom', 'react-router-dom'] },
      },
    },
  },
}));
