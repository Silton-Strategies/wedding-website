// `npm test` ends with this once every test has passed, and leaves a note in the build folder naming the
// commit the tests ran on. The check Wrangler runs before it publishes (scripts/check-config.mjs,
// --from-wrangler) looks for that note, so a build command of `npm run build` alone, which runs no tests,
// can't publish. `astro build` empties the build folder, so a note left by an earlier run never counts for a
// newer build. Cloudflare may skip that check, so on Cloudflare this runs it itself, as the build command's
// last step, and only then unlocks the build (TESTS_LOCK in scripts/site-name.mjs).
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSource, withoutTestsLock } from './site-name.mjs';

/** The note's file name, in dist/ but outside dist/client and dist/server, so it is never published. */
export const TESTS_PASSED = '.tests-passed';
/** The note scripts/check-private.mjs leaves beside it when the build finished and passed the privacy check. */
export const BUILD_PASSED = '.build-passed';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The tests behind the docs' promise that a change that breaks the site stops before it goes live: guests can
 * sign in, the built site works, nothing private is published and the deploy checks hold. `npm test` runs
 * whatever is in test/, so with the folder gone or emptied it passes with nothing checked, and every way of
 * publishing would then go live untested.
 */
export const KIT_TESTS = ['integrity.test.mjs', 'auth.test.mjs', 'sign-in.test.mjs', 'built-worker.test.mjs', 'check-private.test.mjs', 'check-config.test.mjs', 'deploy-gate.test.mjs', 'build-tests-gate.test.mjs'];

/** Why the kit's tests can't have run in the site folder at `dir`, or undefined when they're all there. */
export function missingTests(dir) {
  const folder = join(dir, 'test');
  // A file emptied by hand still runs as a test file, with no test in it.
  const holdsTests = (f) => {
    try {
      return /\btest\(/.test(readFileSync(join(folder, f), 'utf8'));
    } catch {
      return false;
    }
  };
  const gone = existsSync(folder) ? KIT_TESTS.filter((f) => !holdsTests(f)) : KIT_TESTS;
  if (!gone.length) return undefined;
  const what = existsSync(folder) ? `these files in the test folder are missing or empty: ${gone.map((f) => `test/${f}`).join(', ')}` : 'the test folder is missing';
  return `The kit's tests didn't run, because ${what}. They check that guests can sign in and that nothing private goes live, and every publish runs them, so nothing was marked as tested and nothing can be published. Put the test folder back as the kit has it, at the same version as the rest of your copy, then run npm test again. The site itself never reads that folder, but every publish needs it, so keep it whenever you tidy up your copy.`;
}
// Node runs a script from its real place on disk, so in a folder reached through a link (like macOS's /var,
// which is /private/var) this file's own address differs from the path it was started with. Both are
// compared as real paths, or the script would quietly do nothing when run from such a folder.
const startedHere = () => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
// Run by hand, this would leave the note without any test having run, and a bare deploy would then
// publish untested code. npm names the script it runs, so only `npm test`, after the tests, leaves it.
if (startedHere() && process.env.npm_lifecycle_event !== 'test') {
  console.error('scripts/record-tests.mjs only runs as the last step of npm test, after every test has passed. Run npm test instead.');
  process.exit(1);
}
if (startedHere()) {
  const missing = missingTests(root);
  if (missing) {
    console.error(missing);
    process.exit(1);
  }
}
if (startedHere() && existsSync(join(root, 'dist'))) {
  writeFileSync(join(root, 'dist', TESTS_PASSED), `${buildSource(root) ?? 'no-git'}\n`);
  if (process.env.WORKERS_CI === '1') {
    // The same check Wrangler would run, here inside the build command, so a build of a commit that is no
    // longer its branch's newest stops too.
    const gate = spawnSync(process.execPath, [join(root, 'scripts', 'check-config.mjs'), '--from-wrangler'], { cwd: root, stdio: 'inherit' });
    if (gate.status !== 0) process.exit(gate.status ?? 1);
    const config = join(root, 'dist', 'server', 'wrangler.json');
    if (existsSync(config)) writeFileSync(config, withoutTestsLock(readFileSync(config, 'utf8')));
  }
}
