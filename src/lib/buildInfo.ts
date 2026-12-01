/**
 * Which build of the app this is: the commit it was built from, injected by
 * `vite.config.ts` (GitHub Actions' `GITHUB_SHA`, else `git rev-parse HEAD`,
 * else "dev"). The Pages build also writes it to `deploy.txt`, which is how a
 * running tab notices that a newer version has been deployed.
 */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

/** The short form people can compare by eye. */
export function shortBuild(build: string | undefined): string {
  if (!build) return 'an older version';
  return /^[0-9a-f]{7,}$/i.test(build) ? build.slice(0, 7) : build;
}

/** Reads `source-commit=<sha>` out of a deploy.txt body. */
export function parseDeployFile(text: string): string | null {
  const match = /^source-commit=([0-9a-f]{7,40})\s*$/im.exec(text);
  return match ? match[1] : null;
}
