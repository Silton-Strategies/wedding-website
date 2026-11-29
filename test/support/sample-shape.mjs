// What a test may count on in this copy of the site. A host's own copy has its own events, pages and
// photos, so a test that needs the kit's sample skips there instead of failing on every push.
import { existsSync, readFileSync } from 'node:fs';
import config from '../../event.config.ts';
import { RESERVED_SLUGS } from '../../src/lib/validate.ts';

/** The maintainers' workspace, with both kits' samples next to the engine (CONTRIBUTING.md). */
export const kitWorkspace = existsSync(new URL('../../../variants/', import.meta.url));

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

/**
 * The kit itself: the maintainers' workspace, or a copy still holding the kit's sample, with its
 * `sample: true` line and the events the demo guests were written for. A host removes that line and puts
 * in their own events before their first deploy, so from then on their copy counts as their own.
 */
export const kitCopy = kitWorkspace || (config.sample === true && demoFits);
