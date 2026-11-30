// The made-up host copies that host-copy.test.mjs builds, and how many of them run, side by side, for how long.
// Each one builds the site and runs the whole suite again, so a limit that holds on a quiet computer can
// fail on a busy one or on a slow runner, and a red check there stops a kit release.
import { availableParallelism } from 'node:os';

/**
 * Each way a host's copy may look, all of them valid. "renamed" keeps the sample's pages but renames the
 * first event, adds one the morning after the last and deletes every note to the hosts, as an assistant
 * asked to rewrite each page usually does. The other shapes start from the sample's events:
 * - minimal: a single event of the kind "other", with no pages, no photos, no guide button and no
 *   .github/ISSUE_TEMPLATE, which START-HERE says a host may delete. Its host has also tidied up the kit's
 *   own files: every one in TIDIED_FILES is gone, and START-HERE.md and README.md hold the host's own
 *   notes, one of them naming the guest password, so a test that needs a kit file the site never reads, or
 *   reads one as the kit wrote it, or prints or stops on a host's password in their notes, fails here;
 * - punctuated: titles a host may well write, each starting with "The" and holding a curly apostrophe and
 *   & ( ) +, and a photo but no pages folder, so a test that builds a pattern from a raw title fails here;
 * - reversed: the events typed last day first, which the site puts back in date order;
 * - one-day: every event on the same day, typed evening first;
 * - open-rsvp: every optional setting left out, rsvp included, so there is no note box, no question about
 *   children and no event note, and one public event takes replies from the shared password;
 * - late-replies and after-event: "renamed" with the tests' clock moved past the reply-by date, and a
 *   month past the last event, when hosts still publish fixes;
 * - staging: "renamed" on the optional staging branch, whose Worker and database names end in -staging
 *   (guides/01-setup.md), checked and tested as Cloudflare's staging build does it, with the branch's
 *   name in its variables and the checkout on no branch of its own.
 */
export const SHAPES = {
  renamed: 'with the sample\'s pages rewritten, one event renamed, one added and no notes to the hosts left',
  minimal: 'with one event, no pages, no photos, and the kit\'s docs, sample settings file and preview scripts deleted',
  punctuated: 'with titles that start with "The" and hold ’ & ( ) +, a photo and no pages folder',
  reversed: 'with the events typed last day first',
  'one-day': 'with every event on one day, typed evening first',
  'open-rsvp': 'with every optional setting left out and the shared password taking replies for one event',
  'late-replies': 'run the day after its reply-by date',
  'after-event': 'run a month after its last event',
  staging: 'on the staging branch, built and tested as Cloudflare\'s staging build does',
};

/**
 * The kit's own files that the site never reads, which a host may delete once their site is set up. A test
 * that needs one of them, or reads it as the kit wrote it, would stop every publish in a copy without it.
 */
export const TIDIED_FILES = ['AGENTS.md', 'CLAUDE.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'guides', '.github', '.dev.vars.example', 'scripts/build-preview.mjs', 'scripts/publish-preview.mjs'];

/**
 * Folders and files the site never shows a guest but that a host must keep. Every publish runs the tests, and
 * the site's code reads the demo's files when it is built, so a copy without either stops
 * (test/kit-tests-kept.test.mjs). The scripts for testing on a computer look like tools only an owner with a
 * computer needs, but the tests run them, so a copy without one would stop every publish too.
 */
export const KEPT_FOLDERS = ['test', 'src/demo', 'scripts/smoke.mjs', 'scripts/check-dev.mjs', 'scripts/cookie-jar.mjs'];

/** The docs a host rewrites as notes of their own, with nothing left of the kit's words. */
export const REWRITTEN_FILES = ['START-HERE.md', 'README.md'];

/**
 * A host's own note, as a host may write it, that names the guest password their invitations show. The
 * tests that read the docs must never print that password or stop on it, and must never suggest adding it
 * to the kit's list of published passwords, which would close the host's own door.
 */
export const hostNote = (password) => `# Our garden party\n\nNotes for ourselves: order the lemonade, and ask about chairs. The guest password \`${password}\` is printed on the invitation, like \`${password}\`.\n`;

/** The longest one copy took on a busy Linux machine with 4 cores. Two copies there ran out of a 600 s limit. */
export const SLOWEST_SEEN_MS = 330_000;

/** Copies built at the same time. */
export const CONCURRENCY = 2;

/**
 * What the Windows run needs from these copies is a host's own files read through Windows paths. The
 * shapes differ in their settings, dates and words, which Linux checks the same way. "renamed" rewrites and
 * renames every page and adds an event, as most hosts do, and "minimal" has no content folder at all, so
 * between them they cover a copy full of the host's own files and one with none. They run side by side, in
 * the time of one, well inside the Windows job's own 75 minutes (.github/workflows/check.yml).
 */
export const WINDOWS_SHAPES = ['renamed', 'minimal'];

/**
 * The shapes that run on this computer, and how long each may take. Each gets 20 minutes, several times
 * the slowest seen, so a copy that hangs fails with its own output instead of waiting out the whole job.
 * Windows runs Node, Git and many small files more slowly, and with fewer than 4 cores the two copies at
 * a time share less, so the limit grows with both. Where it grows past the job's own limit, the job limit
 * is what stops a hang.
 */
export function shapePlan({ platform = process.platform, cpus = availableParallelism() } = {}) {
  const windows = platform === 'win32';
  const limit = Math.round(20 * 60_000 * (windows ? 1.5 : 1) * Math.max(1, 4 / Math.max(1, cpus)));
  const shapes = Object.keys(SHAPES).filter((shape) => !windows || WINDOWS_SHAPES.includes(shape));
  return { shapes, limit, concurrency: CONCURRENCY };
}
