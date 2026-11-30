// The Worker's name from wrangler.jsonc, handed to the site's code while it is built. The site can't
// read wrangler.jsonc itself, because the local test server (`npm run dev`) refuses to let the site's
// code open Wrangler's own config file. src/lib/db.ts writes this name into the database, so two
// sites never share one guest list.
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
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

/** What the build reads into the site, so a file here that GitHub doesn't hold still goes live. */
const BUILD_INPUTS = ['content', 'src', 'public', 'event.config.ts'];

/**
 * The files with changes that aren't committed, named as the hosts see them, in the Git copy at `cwd` (this
 * process's own folder when left out). Throws when Git can't be used there.
 *
 * Untracked files are listed one by one whatever the computer's Git settings say, and in the folders the build
 * reads, even ones that only this computer's own Git settings ignore, since the build reads them anyway. The
 * repository's own .gitignore still counts there, because what it leaves out, like a guest spreadsheet, the
 * build never reads. A file that Git shows as changed only because an editor saved it with Windows line
 * endings is left out, since what GitHub would get is the same.
 */
export function uncommittedFiles(cwd) {
  const git = (...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  // Each entry starts with a two-letter status, the first often a space, so it's read untrimmed, or the first
  // name loses a letter. A renamed file is followed by its old name, which is left out.
  const status = git('status', '--porcelain', '-z', '--untracked-files=all').split('\0');
  const differs = new Set(git('diff', '--name-only', '-z').split('\0'));
  const files = [];
  for (let i = 0; i < status.length; i++) {
    const entry = status[i];
    if (!entry) continue;
    if (/^[RC]/.test(entry)) i++;
    const file = entry.slice(3);
    if (entry.startsWith(' M') && !differs.has(file)) continue;
    files.push(file);
  }
  const hidden = git('ls-files', '--others', '--full-name', '-z', '--exclude-per-directory=.gitignore', '--', ...BUILD_INPUTS.map((p) => `:(top)${p}`)).split('\0');
  for (const file of hidden) if (file && !files.includes(file)) files.push(file);
  return files;
}

/**
 * The commit this folder holds, with -dirty added when some files have changes that aren't committed, or
 * undefined without Git. The deploy checks compare it with the folder at deploy time, so a build made on
 * another branch can't go live from a clean main.
 */
export function buildSource(root) {
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return `${head}${uncommittedFiles(root).length ? '-dirty' : ''}`;
  } catch {
    return undefined;
  }
}

/**
 * Where `npm run deploy`'s first check writes the commit it approved: inside the Git folder of the copy at `cwd`,
 * which is never committed or uploaded. The check Wrangler runs at the deploy's end publishes only a build of that
 * commit, so one made, pulled or switched to while the build and tests run never goes live without the checks.
 * Throws when Git can't be used there.
 */
export function approvalFile(cwd = process.cwd()) {
  return resolve(cwd, execFileSync('git', ['rev-parse', '--git-path', 'event-site-deploy-approved'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
}

/**
 * Where a build on Cloudflare points Wrangler until `npm test` has passed on it. Cloudflare may skip the step
 * Wrangler runs before it publishes, so on Cloudflare the build itself names a file that doesn't exist, and
 * Wrangler then stops before uploading anything, with this path in its message. scripts/record-tests.mjs puts
 * the real file back once the tests have passed.
 */
export const TESTS_LOCK = 'the-kit-tests-did-not-run/set-the-build-command-to-npm-run-build-and-npm-test/';

/**
 * The Wrangler config that `astro build` wrote, with the deploy checks added as its build step, and on
 * Cloudflare (`locked`) with the site's own file held back until the tests pass.
 */
export function withDeployGate(json, source, locked = false) {
  const config = JSON.parse(json);
  const command = /^[0-9a-f]{7,64}(-dirty)?$/.test(source ?? '') ? `${DEPLOY_GATE} --built-from ${source}` : DEPLOY_GATE;
  const main = locked && typeof config.main === 'string' && !config.main.startsWith(TESTS_LOCK) ? `${TESTS_LOCK}${config.main}` : config.main;
  return JSON.stringify({ ...config, main, build: { ...config.build, command } });
}

/** The same config with the site's own file named again, once the tests have passed on the build. */
export function withoutTestsLock(json) {
  const config = JSON.parse(json);
  if (typeof config.main !== 'string' || !config.main.startsWith(TESTS_LOCK)) return json;
  return JSON.stringify({ ...config, main: config.main.slice(TESTS_LOCK.length) });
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
          if (out?.type === 'asset' && typeof out.source === 'string') out.source = withDeployGate(out.source, buildSource(root), process.env.WORKERS_CI === '1');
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
