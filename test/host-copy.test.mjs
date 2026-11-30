// A host's own copy has its own Worker name, its own events and none of the sample's text, and it is
// published on any day, before or after its reply-by date and its event. GitHub's check runs `npm run check`
// on every push of that copy and every deploy runs `npm test`, so this fails if any check or test there could
// only pass on the kit's untouched sample or on today's date, which would stop every host's deploys with
// nothing they can fix.
//
// It runs the whole suite again in each copy, which makes `npm test` take many times as long, and what it
// guards is the kit's own tests. So it runs only in GitHub's check in the kit's own two repositories and in
// the maintainers' workspace, and skips in every family's copy, even a fresh one that still holds the sample
// (support/sample-shape.mjs).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { kitCopy } from './support/sample-shape.mjs';
import { withOpenRsvp } from './support/config-shapes.mjs';
import { REWRITTEN_FILES, SHAPES, TIDIED_FILES, hostNote, shapePlan } from './support/host-shapes.mjs';
import { GUEST } from './support/passwords.mjs';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const load = async (file) => import(pathToFileURL(file).href);
const byDate = (a, b) => a.date.localeCompare(b.date) || a.time.padStart(5, '0').localeCompare(b.time.padStart(5, '0'));
const noon = (day, days = 0) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400_000);
const dayAfter = (day) => noon(day, 1).toISOString().slice(0, 10);

// The shapes, which of them run on each system and how long each may take are in support/host-shapes.mjs.

/** Rewrites the copy the way a host does in START-HERE steps 3 to 6, with made-up words of their own, and says when its tests run. */
async function personalize(dir, shape) {
  const wrangler = join(dir, 'wrangler.jsonc');
  // A host's copy has a name of its own and DEMO_MODE "false", even when this copy of the kit runs with a
  // demo's settings, whose name holds the word demo and whose DEMO_MODE is "true".
  const ownSettings = (text) => text
    .replace(/("(?:name|database_name)"\s*:\s*)"[^"]*"/g, '$1"spring-celebration"')
    .replace(/("DEMO_MODE"\s*:\s*)"true"/g, '$1"false"');
  writeFileSync(wrangler, ownSettings(readFileSync(wrangler, 'utf8')));
  const { SAMPLE_WORDS = [], SAMPLE_NAMES = [], SAMPLE_FULL_NAMES = [], SAMPLE_FIRST_NAMES = [], SAMPLE_FILES = [], SAMPLE_STORIES = [], SAMPLE_SENTENCES = [], SAMPLE_PLACE_KINDS = [], HOST_NOTE = '(Hosts:', STAND_IN_HOSTS = [] } = await load(join(dir, 'scripts/sample-check.mjs'));
  // The sample's gift and charity links go to a stand-in address, and a host puts in their own page.
  const standIn = new RegExp(`https?://(?:[\\w-]+\\.)*(?:${STAND_IN_HOSTS.map(escape).join('|') || '(?!)'})(?![\\w.-]*\\w)`, 'gi');
  const own = (text) => {
    // The sample's people become the host's own, so the name at the top of the home page is theirs too.
    // Phrases like "the Ellis home" go first, longest first, so no part of one is left behind for the check to find.
    for (const name of [...SAMPLE_NAMES].sort((a, b) => b.length - a.length)) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'giu'), 'Riley Lakeside');
    for (const name of SAMPLE_FULL_NAMES) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'giu'), 'Riley Lakeside');
    for (const word of SAMPLE_WORDS) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(word)}(?![\\p{L}\\p{N}])`, 'giu'), 'Lakeside');
    // A sample first name on its own, like "Jamie" in a line of the wedding's pages, becomes the host's too.
    for (const name of SAMPLE_FIRST_NAMES) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'gu'), 'Riley');
    // The sample's stories and plans become the host's own, as a host who rewrites each page writes them, and
    // so do its places, which would otherwise keep the sample's Boathouse or Wharf under the host's town.
    for (const words of [...SAMPLE_STORIES, ...SAMPLE_SENTENCES]) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(words).replace(/'/g, "['’]").replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu'), 'our own plans');
    for (const kind of SAMPLE_PLACE_KINDS) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(kind)}(?![\\p{L}\\p{N}])`, 'gu'), 'Hall');
    return text.replace(standIn, 'https://lakeside-garden.test').split(HOST_NOTE).join('(Note:');
  };

  // The config is written back as plain data, as a host's assistant may do, so its comments go too.
  let config = structuredClone((await load(join(dir, 'event.config.ts'))).default);
  delete config.sample;
  const sorted = [...config.events].sort(byDate);
  const [first] = sorted;
  const last = sorted.at(-1);
  const asRenamed = ['renamed', 'late-replies', 'after-event', 'staging'].includes(shape);
  const renamed = asRenamed ? { [first.slug]: 'host-welcome-supper' } : {};
  if (shape === 'minimal') {
    Object.assign(config, { kind: 'other', siteName: 'Our Garden Party', siteNameLines: ['Our Garden', 'Party'], rsvp: {} });
    config.hero = { before: 'Please join us for', name: 'Our Garden Party', after: 'in the park' };
    config.events = [{ slug: 'garden-party', title: 'Garden Party', label: 'Saturday afternoon', date: first.date, time: '14:00', endTime: '17:00', place: 'Lakeside Park', address: ['1 Example Way', 'Lakeside'] }];
    delete config.guide;
  } else if (shape === 'punctuated') {
    const titles = ['The Riley’s Supper & Songs (+ Dessert)', 'The Morning Service (Shacharit) & Riley’s Kiddush', 'The Dance Party + Riley’s Dessert (Late)'];
    config.events.forEach((e, i) => (e.title = titles[i % titles.length]));
    delete config.guide;
  } else if (shape === 'reversed') {
    config.events = sorted.reverse();
  } else if (shape === 'one-day') {
    sorted.forEach((e, i) => Object.assign(e, { date: first.date, time: `${11 + 3 * i}:00`, endTime: `${13 + 3 * i}:00` }));
    config.events = sorted.reverse();
  } else if (shape === 'open-rsvp') {
    config = withOpenRsvp({ ...config, rsvp: {} });
    for (const key of ['doorTitle', 'doorLabel', 'showNameOnDoor', 'lang']) delete config[key];
    delete config.hero.hebrewName;
    delete config.hero.otherName;
    for (const e of config.events) for (const key of ['note', 'maps', 'livestream']) delete e[key];
    // One choice a host may make the other way: no map links for an event.
    config.events.at(-1).maps = false;
  } else {
    first.slug = renamed[first.slug];
    // It sorts last, so the site's first event is still the renamed one.
    config.events.push({ slug: 'lakeside-coffee', title: 'Lakeside Coffee', label: 'The next morning', date: dayAfter(last.date), time: '09:30', endTime: '11:30', place: 'Lakeside Cafe', address: ['1 Example Way', 'Lakeside'], note: 'Coffee and bagels before everyone heads home.' });
  }
  const strings = (v) => (typeof v === 'string' ? own(v) : Array.isArray(v) ? v.map(strings) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strings(x)])) : v);
  const pageNames = Object.fromEntries(SAMPLE_FILES.map((f) => [f.replace(/\.md$/, ''), `our-${f.replace(/\.md$/, '')}`]));
  if (config.guide?.page in pageNames) config.guide.page = pageNames[config.guide.page];
  writeFileSync(join(dir, 'event.config.ts'), `export default ${JSON.stringify(strings(config), null, 2)};\n`);
  const now = shape === 'late-replies' ? noon(config.rsvpBy, 1) : shape === 'after-event' ? noon(last.date, 30) : null;

  const pages = join(dir, 'content/pages');
  const photo = join(dir, 'content/photos/placeholder.png');
  if (shape === 'punctuated' && existsSync(photo)) renameSync(photo, join(dir, 'content/photos/our-garden.png'));
  rmSync(photo, { force: true });
  if (shape === 'minimal') {
    // GitHub drops a folder once its last file is gone, so a site with no pages or photos has no content folder.
    rmSync(join(dir, 'content'), { recursive: true, force: true });
    rmSync(join(dir, '.github/ISSUE_TEMPLATE'), { recursive: true, force: true });
    // The kit's own files, which a host may delete or rewrite as their own notes.
    for (const f of TIDIED_FILES) rmSync(join(dir, f), { recursive: true, force: true });
    for (const f of REWRITTEN_FILES) writeFileSync(join(dir, f), hostNote(GUEST));
    return { now };
  }
  if (shape === 'punctuated') {
    rmSync(pages, { recursive: true, force: true });
    return { now };
  }
  if (!existsSync(pages)) return { now };
  for (const f of SAMPLE_FILES) if (existsSync(join(pages, f))) renameSync(join(pages, f), join(pages, `our-${f}`));
  for (const f of readdirSync(pages)) {
    let text = readFileSync(join(pages, f), 'utf8');
    // Lines that show the sample photo go, as step 6 asks.
    text = text.split('\n').filter((line) => !line.includes('placeholder.png')).join('\n');
    text = text.replace(/^[ \t]*sample[ \t]*:[ \t]*true[ \t]*(#.*)?\r?\n/gm, '');
    // Every note to the hosts goes, hidden or not.
    text = own(text.replace(/<!--[\s\S]*?-->\s*/g, ''));
    for (const [from, to] of Object.entries(renamed)) text = text.replace(/^for:.*$/m, (line) => line.replace(new RegExp(`(?<![\\w-])${escape(from)}(?![\\w-])`, 'g'), to));
    for (const [from, to] of Object.entries(pageNames)) text = text.replace(new RegExp(`(?<![\\w-])${escape(from)}(?![\\w-])`, 'g'), to);
    writeFileSync(join(pages, f), text);
  }
  return { now };
}

/**
 * Moves the copy onto the optional staging branch the way guides/01-setup.md has it: a branch of its own
 * whose wrangler.jsonc names the staging Worker and its own database, both ending in -staging. Cloudflare's
 * staging build then checks out that branch's commit on no branch of its own and names the branch only in
 * its variables, which are what it hands the checks and the tests.
 */
function toStaging(dir, git, env) {
  const wrangler = join(dir, 'wrangler.jsonc');
  let text = readFileSync(wrangler, 'utf8').replace(/("(?:name|database_name)"\s*:\s*)"[^"]*"/g, '$1"spring-celebration-staging"');
  // Cloudflare's builds can't make the database, so its id is written down first. This one is made up.
  if (!/"database_id"\s*:/.test(text)) text = text.replace(/("database_name"\s*:\s*"[^"]*")/, '$1, "database_id": "0123abcd-4567-89ab-cdef-0123456789ab"');
  git('switch', '-q', '-c', 'staging');
  writeFileSync(wrangler, text);
  git('commit', '-q', '-am', 'our staging site');
  git('push', '-q', 'origin', 'staging');
  git('checkout', '-q', '--detach');
  return { ...env, WORKERS_CI: '1', WORKERS_CI_BRANCH: 'staging', WRANGLER_CI_OVERRIDE_NAME: 'spring-celebration-staging' };
}

/**
 * A command's result with the guest password in the host's own notes hidden from its output, and whether
 * it was there, so a failure can say a check printed it without printing it again.
 */
const hidden = (r) => ({ ...r, leaked: r.out.includes(GUEST), out: r.out.split(GUEST).join('[the host\'s password]') });

function run(cmd, args, { cwd, env }) {
  const child = spawn(cmd, args, { cwd, env });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

async function checkCopy(shape) {
  const repo = `example-family/${shape}-celebration`;
  const home = mkdtempSync(join(tmpdir(), 'host-copy-'));
  const dir = copySite(join(home, 'site'));
  const github = await githubStub();
  try {
    const { now } = await personalize(dir, shape);
    // A private copy on GitHub, cloned onto the host's computer and on main, as START-HERE step 8B has it.
    const remote = join(home, 'github.com', `${repo}.git`);
    mkdirSync(remote, { recursive: true });
    const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    execFileSync('git', ['init', '-q', '-b', 'main', dir]);
    git('add', '-A');
    git('commit', '-q', '-m', 'our event');
    git('remote', 'add', 'origin', remote);
    git('push', '-q', 'origin', 'main');

    const env = shape === 'staging' ? toStaging(dir, git, cleanEnv(github.env)) : cleanEnv(github.env);
    for (const script of ['check-config.mjs', 'check-private.mjs', 'check-contrast.mjs']) {
      const r = hidden(await run(process.execPath, [join('scripts', script)], { cwd: dir, env }));
      assert.equal(r.leaked, false, `${shape}, ${script} printed the guest password from the host's own notes:\n${r.out}`);
      assert.equal(r.code, 0, `${shape}, ${script}:\n${r.out}`);
      assert.doesNotMatch(r.out, /Not ready to publish yet/, `${shape}, ${script}`);
    }
    const deploy = hidden(await run(process.execPath, ['scripts/check-config.mjs', '--deploy'], { cwd: dir, env }));
    assert.equal(deploy.leaked, false, `${shape}, the deploy check printed the guest password from the host's own notes:\n${deploy.out}`);
    assert.equal(deploy.code, 0, `${shape}:\n${deploy.out}`);

    // The tests themselves, as `npm test` runs them, all but this one.
    const tests = readdirSync(join(dir, 'test')).filter((f) => f.endsWith('.test.mjs') && f !== 'host-copy.test.mjs').map((f) => `test/${f}`);
    const suite = hidden(await run(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--test', '--test-reporter=dot', ...tests], { cwd: dir, env: now ? { ...env, TEST_NOW: now.toISOString() } : env }));
    assert.equal(suite.leaked, false, `${shape}, a test printed the guest password from the host's own notes:\n${suite.out.slice(-6000)}`);
    assert.doesNotMatch(suite.out, /add (?:it|them) to GUIDE_PASSWORDS/i, `${shape}, a test suggested adding a password of the host's to the kit's published list`);
    // The names of the failed tests come first, since the dot reporter's details can run long.
    const failed = [...new Set(suite.out.split('\n').filter((l) => l.includes('✖')).map((l) => l.trim()))].join('\n');
    assert.equal(suite.code, 0, `${shape}${now ? ` on ${now.toISOString()}` : ''}, failed:\n${failed}\n\n${suite.out.slice(-6000)}`);
  } finally {
    github.close();
    rmSync(home, { recursive: true, force: true });
  }
}

const plan = shapePlan();
describe('a host\'s own copy passes npm run check and the deploy check', { concurrency: plan.concurrency, skip: !kitCopy && 'this copy is a host\'s own, and these check the kit\'s tests' }, () => {
  for (const [shape, name] of Object.entries(SHAPES)) {
    const skip = !plan.shapes.includes(shape) && 'on Windows only the copies that differ in their files run, and Linux and macOS run every one (support/host-shapes.mjs)';
    test(name, { timeout: plan.limit, skip }, () => checkCopy(shape));
  }
});
