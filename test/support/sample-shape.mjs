// What a test may count on in this copy of the site. A host's own copy has its own events, pages and
// photos, so a test that needs the kit's sample skips there instead of failing on every push.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import config from '../../event.config.ts';
import { RESERVED_SLUGS } from '../../src/lib/validate.ts';
import { holdsSample } from '../../scripts/sample-check.mjs';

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

/**
 * Whether event.config.ts is still the kit's sample. Demo mode runs only there (src/demo/seed.ts), so in a
 * host's own copy a test of how the demo behaves has nothing to run.
 */
export const sampleConfig = holdsSample(config);

/**
 * One kit's sample from SAMPLE_EVENTS in scripts/sample-check.mjs as an event.config.ts, built on `base` for the
 * settings the comparison doesn't read, so a test can run each kit's sample in a host's copy too.
 */
export const asSampleConfig = (s, base = config) => ({
  ...base,
  sample: true,
  hero: { ...base.hero, name: s.hero },
  placeLine: s.placeLine,
  siteName: s.siteName,
  siteNameLines: s.siteNameLines,
  hosts: s.hosts,
  contact: s.contact,
  events: s.events.map((e) => structuredClone(e)),
});

/** The reason a test of demo mode itself skips in a host's copy, for node:test's skip option. */
export const SAMPLE_SKIP = !sampleConfig && 'demo mode runs only on the kit\'s own sample, and this copy holds its own event';

/** The reason a test of the demo's made-up guests skips in a host's copy, for node:test's skip option. */
export const DEMO_SKIP = SAMPLE_SKIP || (!demoFits && 'the demo guests are written for the kit\'s sample events, not this site\'s');

/** The kit's own two public repositories on GitHub, which every family's copy starts from. */
const KIT_REPOS = ['silton-strategies/brit-mitzvah-website', 'silton-strategies/wedding-website'];

/**
 * The kit itself: the maintainers' workspace, or GitHub's check in one of the kit's own repositories while
 * it still holds the sample. The checks that run only here run the whole suite again inside each made-up
 * host copy of support/host-shapes.mjs, which makes `npm test` take many times as long. They are what keeps
 * the kit's tests passing on every host's copy, and a family's copy gets those tests already checked. A
 * family's fresh copy also still holds the sample until they put in their own events, so the sample alone
 * can't tell the two apart, and running them there would make a family's first pull requests slow enough to
 * time out on GitHub. A clone of the kit on a computer counts as a family's copy too, since an assistant may
 * start a family's site from one, and a few minutes' check there shouldn't take twenty.
 */
export const kitCopy = kitWorkspace || (KIT_REPOS.includes(process.env.GITHUB_REPOSITORY?.toLowerCase()) && config.sample === true && demoFits);

/**
 * The reason a test of the kit's own docs or GitHub check skips in a family's copy. A family may rewrite or
 * delete those files, and a test about them failing there would stop every publish over a file the site
 * never reads.
 */
export const KIT_ONLY = !kitCopy && 'this checks the kit\'s own docs and GitHub check, which a family\'s copy may change or delete';

/**
 * The reason a test of one of the kit's own scripts skips in a copy that no longer has it. The site never
 * runs the preview scripts, so a family may delete them, and a test that needs one would otherwise stop
 * every publish in their copy over a file the site never reads.
 */
export const withoutScript = (...names) => {
  const gone = names.filter((name) => !existsSync(new URL(`../../scripts/${name}`, import.meta.url)));
  return gone.length > 0 && `this copy has no ${gone.map((name) => `scripts/${name}`).join(' or ')}, which the site never runs`;
};

/** One of the kit's own scripts, or an empty module in a copy that no longer has it (withoutScript). */
export const loadScript = async (name) => (withoutScript(name) ? {} : import(new URL(`../../scripts/${name}`, import.meta.url).href));
