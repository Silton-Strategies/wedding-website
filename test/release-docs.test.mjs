// What a host or the kit's maintainers read before an update, a publish or a release. These fail when a
// doc loses a step whose absence quietly ships old code, takes over a domain, or releases a broken commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { KIT_ONLY } from './support/sample-shape.mjs';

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
