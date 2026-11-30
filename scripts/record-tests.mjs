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
