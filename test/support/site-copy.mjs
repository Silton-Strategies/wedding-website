// Makes a throwaway copy of this site, the way a host's own copy looks, so a test can change its name or
// its content without touching the real one. node_modules is shared, not copied.
import { cpSync, existsSync, symlinkSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const siteRoot = fileURLToPath(new URL('../../', import.meta.url));
const skip = new Set(['node_modules', 'dist', '.astro', '.wrangler', '.git', '.dev.vars']);

export function copySite(dest) {
  cpSync(siteRoot, dest, { recursive: true, filter: (src) => !skip.has(relative(siteRoot, src).split(sep)[0]) });
  // A junction, which Windows lets anyone make. Other systems ignore the type.
  if (existsSync(join(siteRoot, 'node_modules'))) symlinkSync(join(siteRoot, 'node_modules'), join(dest, 'node_modules'), 'junction');
  return dest;
}

/** Environment for a child process with Cloudflare's, npm's and the deploy checks' own variables left out. */
export function cleanEnv(more = {}) {
  const keep = Object.entries(process.env).filter(([k]) => !/^(WORKERS_CI|WRANGLER_|NODE_OPTIONS$|NODE_TEST_CONTEXT$|npm_|REPO_PRIVATE_CONFIRMED|DEPLOY_OUTSIDE_MAIN|KEEP_SAMPLE_WORDS|ALLOW_UNKNOWN_BRANCH|ALLOW_LIVE_NOT_ON_MAIN|CLOUDFLARE_|GITHUB_)|proxy/i.test(k));
  return { ...Object.fromEntries(keep), ...more };
}
