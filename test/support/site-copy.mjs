// Makes a throwaway copy of this site, the way a host's own copy looks, so a test can change its name or
// its content without touching the real one. node_modules is shared, not copied.
import { cpSync, existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const siteRoot = fileURLToPath(new URL('../../', import.meta.url));
const skip = new Set(['node_modules', 'dist', '.astro', '.wrangler', '.git', '.dev.vars']);

/**
 * A wrangler.jsonc as a site's live branch has it. On the optional staging branch, "name" and
 * "database_name" end in -staging (guides/01-setup.md), and the deploy check passes that ending only where
 * it can tell the build is for the staging branch. A throwaway copy is on no branch, and the tests leave out
 * the variables that tell it, so a copy made there keeps the live names instead.
 */
export const liveNames = (text) => text.replace(/("(?:name|database_name)"\s*:\s*"[^"]*?)-staging"/g, '$1"');

export function copySite(dest) {
  cpSync(siteRoot, dest, { recursive: true, filter: (src) => !skip.has(relative(siteRoot, src).split(sep)[0]) });
  const wrangler = join(dest, 'wrangler.jsonc');
  const text = existsSync(wrangler) ? readFileSync(wrangler, 'utf8') : '';
  if (liveNames(text) !== text) writeFileSync(wrangler, liveNames(text));
  // A junction, which Windows lets anyone make. Other systems ignore the type.
  if (existsSync(join(siteRoot, 'node_modules'))) symlinkSync(join(siteRoot, 'node_modules'), join(dest, 'node_modules'), 'junction');
  return dest;
}

/** Environment for a child process with Cloudflare's, npm's and the deploy checks' own variables left out. */
export function cleanEnv(more = {}) {
  const keep = Object.entries(process.env).filter(([k]) => !/^(WORKERS_CI|WRANGLER_|NODE_OPTIONS$|NODE_TEST_CONTEXT$|npm_|REPO_PRIVATE_CONFIRMED|DEPLOY_OUTSIDE_MAIN|KEEP_SAMPLE_WORDS|ALLOW_UNKNOWN_BRANCH|ALLOW_LIVE_NOT_ON_MAIN|CLOUDFLARE_|GITHUB_|MSYSTEM$)|proxy/i.test(k));
  return { ...Object.fromEntries(keep), ...more };
}
