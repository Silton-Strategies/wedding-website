// `npm test` ends with this once every test has passed, and leaves a note in the build folder naming the
// commit the tests ran on. On Cloudflare's GitHub deploys, the check Wrangler runs before it publishes
// (scripts/check-config.mjs, --from-wrangler) looks for that note, so a build command of `npm run build`
// alone, which runs no tests, can't publish. `astro build` empties the build folder, so a note left by an
// earlier run never counts for a newer build.
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSource } from './site-name.mjs';

/** The note's file name, in dist/ but outside dist/client and dist/server, so it is never published. */
export const TESTS_PASSED = '.tests-passed';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv[1] === fileURLToPath(import.meta.url) && existsSync(join(root, 'dist'))) {
  writeFileSync(join(root, 'dist', TESTS_PASSED), `${buildSource(root) ?? 'no-git'}\n`);
}
