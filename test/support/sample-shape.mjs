// What a test may count on in this copy of the site. A host's own copy has its own events, pages and
// photos, so a test that needs the kit's sample skips there instead of failing on every push.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import config from '../../event.config.ts';
import { RESERVED_SLUGS } from '../../src/lib/validate.ts';

/** Where the maintainers' workspace keeps both kits' samples, next to the engine (CONTRIBUTING.md). */
export const variantsDir = fileURLToPath(new URL('../../../variants/', import.meta.url));

/**
 * The maintainers' workspace. A host's clone may sit next to a folder of their own named variants, so the
 * workspace is told by the marker file its variants folder holds. Each kit gets only its own sample from
 * there, never the marker.
 */
export const kitWorkspace = existsSync(`${variantsDir}.event-kit-workspace`);

/** The kits whose samples the workspace holds, each a folder in variantsDir. None outside the workspace. */
export const kitVariants = kitWorkspace ? readdirSync(variantsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];

/**
 * Whether the made-up demo guests in src/demo/guests.csv were written for this site's events. The demo
 * reads that file only in the kit's own demo, so once the events change, nothing is lost by skipping it.
 */
export const demoFits = (() => {
  const header = readFileSync(new URL('../../src/demo/guests.csv', import.meta.url), 'utf8').split(/\r?\n/)[0].split(',').map((c) => c.trim());
  const events = header.filter((c) => !RESERVED_SLUGS.includes(c)).sort();
  return JSON.stringify(events) === JSON.stringify(config.events.map((e) => e.slug.replace(/-/g, '_')).sort());
})();

/** The reason a test skips in a host's copy, for node:test's skip option. */
export const DEMO_SKIP = !demoFits && 'the demo guests are written for the kit\'s sample events, not this site\'s';

/** The kit's own two public repositories on GitHub, which every family's copy starts from. */
const KIT_REPOS = ['silton-strategies/brit-mitzvah-website', 'silton-strategies/wedding-website'];

/** The GitHub owner and name of this copy: GitHub's check says it, and on a computer the clone's own address does. */
function repoName() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY.toLowerCase();
  try {
    const url = execFileSync('git', ['-C', fileURLToPath(new URL('../../', import.meta.url)), 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return url.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\/?$/i)?.[1].toLowerCase();
  } catch {
    return undefined;
  }
}

/**
 * The kit itself: the maintainers' workspace, or one of the kit's own repositories while it still holds
 * the sample. The checks that run only here run the whole suite again inside each made-up host copy of
 * support/host-shapes.mjs, which makes `npm test` take many times as long. They are what keeps the kit's
 * tests passing on every host's copy, and a family's copy gets those tests already checked. A family's
 * fresh copy also still holds the sample until they put in their own events, so the sample alone can't
 * tell the two apart, and running them there would make a family's first pull requests slow enough to
 * time out on GitHub.
 */
export const kitCopy = kitWorkspace || (KIT_REPOS.includes(repoName()) && config.sample === true && demoFits);
