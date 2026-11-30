// What a host or the kit's maintainers read before an update, a publish or a release. These fail when a
// doc loses a step whose absence quietly ships old code, takes over a domain, or releases a broken commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { KIT_ONLY, kitWorkspace, variantsDir } from './support/sample-shape.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

test('on Path B, a later publish installs the lockfile\'s packages before it deploys', { skip: KIT_ONLY }, () => {
  // Without npm ci, a merged package fix builds with the old package still installed, and every check passes.
  const later = /To publish later changes, [^.]*\./.exec(flat(read('START-HERE.md')))?.[0];
  assert.ok(later, 'START-HERE says how to publish later changes');
  assert.ok(later.indexOf('`npm ci`') >= 0 && later.indexOf('`npm ci`') < later.indexOf('`npm run deploy`'), later);
  const version = JSON.parse(read('package.json')).version;
  const changelog = read('CHANGELOG.md');
  const start = changelog.indexOf(`\n## ${version}\n`);
  const todo = flat(changelog.slice(start, changelog.indexOf('\n## ', start + 1))).split('### What you need to do')[1] ?? '';
  assert.match(todo, /On Path B, run `npm ci` before each `npm run deploy`/);
});

test('a 1.0.0 copy is told the old placeholder photo\'s hidden details are the kit\'s own, and to delete it', { skip: KIT_ONLY }, () => {
  const version = JSON.parse(read('package.json')).version;
  const changelog = read('CHANGELOG.md');
  const start = changelog.indexOf(`\n## ${version}\n`);
  const todo = flat(changelog.slice(start, changelog.indexOf('\n## ', start + 1))).split('### What you need to do')[1] ?? '';
  assert.match(todo, /If your copy says 1\.0\.0 and the build or the check says `content\/photos\/placeholder\.png` is the kit's own sample photo from version 1\.0\.0,\*\* delete that file\./);
});

test('assistants are told never to add a route to wrangler.jsonc, and to add web addresses in the dashboard', { skip: KIT_ONLY }, () => {
  const agents = flat(read('AGENTS.md'));
  assert.match(agents, /never add `routes` or `route` to `wrangler\.jsonc` yourself, a zone route included/i);
  assert.match(agents, /Add web addresses only in the dashboard/);
  assert.match(agents, /Never add a route of any kind\./);
});

test('guide 4\'s font prompt changes package.json and package-lock.json together', { skip: KIT_ONLY }, () => {
  const guide = flat(read('guides/04-design-and-themes.md'));
  const prompt = /I'd like to use the font [^`]*/.exec(guide)?.[0] ?? '';
  assert.match(prompt, /with npm install, so that package\.json and package-lock\.json change together/);
  assert.match(prompt, /don't edit package\.json by hand/);
});

test('guide 1 says the paid plan is needed from the first import, as README and START-HERE do', { skip: KIT_ONLY }, () => {
  const need = flat(read('guides/01-setup.md')).split('## What you need')[1].split('## Steps')[0];
  assert.doesNotMatch(need, /a free account that runs your site/);
  assert.match(need, /From your first guest list import, .* until after the event, you need its Workers Paid plan, about 5 dollars a month/);
  assert.match(flat(read('README.md')), /you need its Workers Paid plan, about 5 dollars a month/);
});

test('the maintainers\' list before going public names every check job, a fully passed run before a tag, and the About box', { skip: KIT_ONLY }, () => {
  const list = flat(read('CONTRIBUTING.md')).split('### Before the repositories go public')[1].split('### The static previews')[0];
  const jobs = parse(read('.github/workflows/check.yml')).jobs;
  // A matrix job reports one check per entry, under the entry's name.
  const names = Object.entries(jobs).flatMap(([id, job]) => job.strategy?.matrix?.include?.map((m) => m.name) ?? [job.name ?? id]);
  assert.ok(names.length >= 8, names.join(', '));
  const ruleset = /Require status checks to pass\*\* with the checks ([^.]*)/.exec(list)?.[1] ?? '';
  for (const name of names) assert.ok(ruleset.includes(`\`${name}\``), `the main ruleset requires ${name}`);
  assert.match(list, /set its \*\*Enforcement status\*\* to \*\*Active\*\*/);
  assert.match(list, /Tag only a commit whose \*\*Check\*\* run on GitHub's \*\*Actions\*\* tab finished with every job passed/);
  assert.match(list, /\*\*About\*\* box, on its front page, has a short description, the kit's preview address under \*\*Website\*\*, and topics/);
});

test('the maintainers try each release on a real Cloudflare build, in a private canary copy, before tagging', { skip: KIT_ONLY }, () => {
  // Path A's stops lean on Cloudflare's build container, which the tests only imitate, so a change there would
  // reach every family unseen unless a real build runs before each release.
  const text = flat(read('CONTRIBUTING.md'));
  const step = text.split('**Before a release, try it on a real Cloudflare build.**')[1]?.split('### Before the repositories go public')[0] ?? '';
  assert.match(step, /private canary copy of each kit, made with \*\*Use this template\*\*/);
  assert.match(step, /1\. A build of `main` stops before publishing/);
  assert.match(step, /2\. Merging `main` into `live` with a pull request publishes the site/);
  assert.match(step, /3\. A commit made straight to `live` stops before publishing, and its log doesn't say "GitHub's main couldn't be read"/);
  assert.match(step, /4\. With the \*\*Build command\*\* set to `npm run build` alone, a build of `live` stops before publishing/);
  assert.match(step, /5\. With the \*\*Deploy command\*\* set to `npx wrangler versions upload`, a build of `live` uploads a version and doesn't deploy it/);
  assert.match(step, /Write each result in the release's pull request/);
  assert.match(text, /- \[ \] The commit you tag passed all five steps of the Cloudflare canary run/);
  // The warning step 3 looks for is the one the build prints.
  assert.ok(read('scripts/check-config.mjs').includes("GitHub's main couldn't be read from Cloudflare's copy of the repository"));
});

test('START-HERE says plainly that the live-on-main and newest-build checks only warn when Cloudflare can\'t read GitHub', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const publish = flat(start.slice(start.indexOf('### 8A-3.'), start.indexOf('## Step 8, Path B')));
  const config = read('scripts/check-config.mjs');
  for (const said of ["GitHub's main couldn't be read", "GitHub's live branch couldn't be read"]) {
    assert.ok(publish.includes(`says "${said}"`), `8A-3 names the warning: ${said}`);
  }
  // The build prints them with the branch names filled in.
  assert.ok(config.includes("GitHub's main couldn't be read"));
  assert.ok(config.includes("GitHub's ${moved.branch} branch couldn't be read") && config.includes("const LIVE_BRANCH = 'live'"));
  assert.match(publish, /these two checks can only warn for your site, not stop anything/);
  assert.match(publish, /never let anyone commit to `live`/);
});

test('START-HERE tells a Windows ARM64 host to switch to the x64 Node, since the deploy\'s tests start the built site', { skip: KIT_ONLY }, () => {
  const start = flat(read('START-HERE.md'));
  assert.doesNotMatch(start, /`npm run deploy` should still work/);
  assert.match(start, /If you already have the ARM64 Node, uninstall it, install the x64 one, and run `npm ci` again/);
  // The test that needs the local runtime is part of npm test, so it runs before every deploy.
  assert.match(read('test/built-worker.test.mjs'), /startBuiltWorker/);
});

test('guide 1 warns before a domain moves to Cloudflare, and gives Path B a real preview and a way back from any device', { skip: KIT_ONLY }, () => {
  const guide = flat(read('guides/01-setup.md'));
  const domain = guide.split('## Optional: your own web address')[1].split('## Optional: a livestream link')[0];
  assert.match(domain, /If the domain isn't on Cloudflare yet,\*\* moving it there changes where all of its DNS records live, its email records included/);
  assert.match(domain, /nameservers/);
  const staging = guide.split('## Optional: a staging site to look at changes first')[1].split('## Optional: your own web address')[0];
  assert.doesNotMatch(staging, /Path B can do the same with `npm run dev`/);
  assert.match(staging, /run `npm run preview` on your computer before each `npm run deploy`/);
  // npm run preview has to run the built site, the way Cloudflare does, not the dev server.
  assert.match(JSON.parse(read('package.json')).scripts.preview, /^npm run build && wrangler dev/);
  assert.match(guide, /On Path B, plan for the event day\.\*\* .*\*\*Rollback\*\*, as in \[Undo a publish\]\(#undo-a-publish\), works from any device/);
});

test('the docs describe the sample-name rule the check runs: a sample first name counts alone unless it is one of the site\'s own names', { skip: KIT_ONLY }, () => {
  const agents = flat(read('AGENTS.md'));
  const guide = flat(read('guides/01-setup.md'));
  for (const [name, text] of [['AGENTS.md', agents], ['guide 1', guide]]) {
    assert.doesNotMatch(text, /count only while another leftover is still there/, name);
    assert.doesNotMatch(text, /stops counting (by itself )?once the rest/, name);
    assert.match(text, /`hero\.name`, `hosts`, `contact` or `siteName`/, name);
    assert.match(text, /KEEP_SAMPLE_WORDS="Dana"/, name);
  }
  // The names the docs use as examples are ones the check treats this way.
  assert.match(read('scripts/sample-check.mjs'), /SAMPLE_FIRST_NAMES = \[[^\]]*'Dana'[^\]]*'Jamie'/);
});

test('AGENTS.md says the open event\'s big number counts shared-password replies, as the Replies page does', { skip: KIT_ONLY }, () => {
  const agents = flat(read('AGENTS.md'));
  assert.doesNotMatch(agents, /never adds them in/);
  assert.match(agents, /counts them in the open event's big number of guests coming/);
  assert.match(read('src/pages/admin/index.astro'), /coming in all: .* with the shared password/);
});

test('AGENTS.md describes a database copy by what the privacy check looks for, not by CREATE TABLE', { skip: KIT_ONLY }, () => {
  const agents = flat(read('AGENTS.md'));
  assert.doesNotMatch(agents, /starts its lines with `CREATE TABLE` and `INSERT INTO`/);
  assert.match(agents, /a copy of the site's database or its settings, including the signing key/);
});

const variant = (kit, file) => readFileSync(`${variantsDir}${kit}/${file}`, 'utf8');
const workspace = !kitWorkspace && 'only in the kit\'s own workspace, which holds both samples';

test('each sample\'s date note names the other faiths\' days that fall on it', { skip: workspace }, () => {
  // A host reads the note as the whole picture for that date, so a clash left out is a clash they never hear of.
  const mitzvah = flat(variant('brit-mitzvah', 'event.config.ts'));
  assert.match(mitzvah, /Eid al-Adha, and it is Pentecost Sunday in Western churches/);
  assert.match(mitzvah, /date: '2027-05-16'/);
  const wedding = flat(variant('wedding', 'event.config.ts'));
  assert.match(wedding, /Pitru Paksha, the fortnight for honoring ancestors when many Hindu families don't hold weddings/);
  assert.match(wedding, /date: '2027-09-18'/);
});

test('the wedding sample\'s notes name gift customs besides a registry, and spell pyebaek the standard way', { skip: workspace }, () => {
  const registry = flat(variant('wedding', 'content/pages/registry.md'));
  assert.match(registry, /Many families give in other ways than a registry, like cash in a card or envelope, red envelopes/);
  assert.match(registry, /shagun/);
  assert.match(registry, /money dance/);
  assert.match(flat(variant('wedding', 'content/pages/ceremony-guide.md')), /pyebaek \(the Korean family bow, also spelled paebaek\)/);
});
