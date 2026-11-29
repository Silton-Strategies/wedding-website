// The Worker's name from wrangler.jsonc, handed to the site's code while it is built. The site can't
// read wrangler.jsonc itself, because the local test server (`npm run dev`) refuses to let the site's
// code open Wrangler's own config file. src/lib/db.ts writes this name into the database, so two
// sites never share one guest list.
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseJsonc } from '../src/lib/validate.ts';

export const SITE_NAME_MODULE = 'virtual:site-name';

export function readSiteName(root) {
  const wrangler = parseJsonc(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'));
  return String(wrangler?.name ?? '');
}

/**
 * The step Wrangler runs before it publishes the built site. `astro build` writes its own Wrangler config
 * for Wrangler to use, so this is how a bare `npx wrangler deploy` after a build still gets the deploy
 * checks (scripts/check-config.mjs, --from-wrangler). Wrangler runs it from the folder it was started in.
 */
export const DEPLOY_GATE = 'node scripts/check-config.mjs --from-wrangler';

/**
 * The commit this folder holds, with -dirty added when some files have changes that aren't committed, or
 * undefined without Git. The deploy checks compare it with the folder at deploy time, so a build made on
 * another branch can't go live from a clean main.
 */
export function buildSource(root) {
  try {
    const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const head = git('rev-parse', 'HEAD');
    return `${head}${git('status', '--porcelain') ? '-dirty' : ''}`;
  } catch {
    return undefined;
  }
}

/** The Wrangler config that `astro build` wrote, with the deploy checks added as its build step. */
export function withDeployGate(json, source) {
  const config = JSON.parse(json);
  const command = /^[0-9a-f]{7,64}(-dirty)?$/.test(source ?? '') ? `${DEPLOY_GATE} --built-from ${source}` : DEPLOY_GATE;
  return JSON.stringify({ ...config, build: { ...config.build, command } });
}

/**
 * Vite plugins that answer `import name from 'virtual:site-name'` with the name, and that keep the deploy
 * checks between a build and Cloudflare.
 */
export function siteNamePlugin(root) {
  const id = `\0${SITE_NAME_MODULE}`;
  return [
    {
      name: 'event-site-name',
      resolveId: (source) => (source === SITE_NAME_MODULE ? id : undefined),
      load(source) {
        if (source !== id) return undefined;
        // A renamed Worker reloads the dev server's copy of the name.
        this.addWatchFile(join(root, 'wrangler.jsonc'));
        return `export default ${JSON.stringify(readSiteName(root))};`;
      },
    },
    {
      name: 'event-site-deploy-checks',
      apply: 'build',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          const out = bundle['wrangler.json'];
          if (out?.type === 'asset' && typeof out.source === 'string') out.source = withDeployGate(out.source, buildSource(root));
        },
      },
    },
  ];
}

/** Runs one of the check scripts from the site's folder, and stops the build with its message if it fails. */
function runCheck(root, script) {
  const r = spawnSync(process.execPath, [join(root, 'scripts', script)], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${r.stdout}${r.stderr}`.trim() || `scripts/${script} stopped the build.`);
}

/**
 * The checks `npm run build` runs around `astro build`, for a build started any other way, like a Cloudflare
 * build command typed as `npx astro build`. Without them, a spreadsheet in the repository or a photo served
 * as a plain file would go live unchecked. The privacy check reads the built files, so it runs at the end.
 */
export function buildChecks(root) {
  const skip = () => process.env.npm_lifecycle_event === 'build';
  return {
    name: 'event-site-build-checks',
    hooks: {
      'astro:build:start': () => {
        if (skip()) return;
        runCheck(root, 'check-config.mjs');
        runCheck(root, 'check-contrast.mjs');
      },
      'astro:build:done': () => {
        if (!skip()) runCheck(root, 'check-private.mjs');
      },
    },
  };
}
