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

test('a Path B site moving to Path A keeps its name and database, and 8A-1 sends it there instead of to a new name', { skip: KIT_ONLY }, () => {
  // Following 8A as written gives a live site a new, empty database and a new name, and every link already sent stops working.
  const guide = read('guides/01-setup.md');
  assert.match(guide, /\n## Switching from Path B to Path A\n/);
  const move = flat(guide.split('## Switching from Path B to Path A')[1].split('\n## ')[0]);
  assert.match(move, /same `name`, `database_name` and `database_id` your computer deploys with, and change none of them/);
  assert.match(move, /your site's Worker, then \*\*Settings\*\*, \*\*Build\*\* \(it may say \*\*Builds\*\*\)\. Select \*\*Connect\*\*/);
  assert.match(move, /Don't use \*\*Create application\*\*/);
  assert.match(move, /set the production branch to `live`/);
  // Cloudflare publishes live only once it builds from live, so the branch comes after the setting, as the 1.0.1 steps do.
  assert.ok(move.indexOf('set the production branch to `live`') < move.indexOf('make a branch named `live` from main'), 'the production branch is set before live is made');
  const start = read('START-HERE.md');
  const make = flat(start.slice(start.indexOf('### 8A-1.'), start.indexOf('### 8A-2.')));
  assert.match(make, /belongs to another site in your account, unless it is this same site's own database from Path B/);
  assert.match(make, /\(guides\/01-setup\.md#switching-from-path-b-to-path-a\)/);
  assert.match(flat(start), /It also lets you switch to Path A later \(\[guide 1\]\(guides\/01-setup\.md#switching-from-path-b-to-path-a\)\)/);
  assert.match(flat(read('AGENTS.md')), /To move a Path B site to Workers Builds \(Path A\), keep all three/);
});

test('assistants are told some of the kit\'s own wording in src is pinned by its tests, so they keep to themes and styles', { skip: KIT_ONLY }, () => {
  // A reworded sign-in sentence fails the tests that every publish runs, so the site can't be published until it's undone.
  const agents = flat(read('AGENTS.md'));
  // Only some sentences are pinned, so the docs mustn't promise a test catches every reworded line.
  assert.match(agents, /\*\*Some of the site's own wording and much of its markup in `src\/` are covered by the kit's tests\.\*\*/);
  assert.match(agents, /Not every sentence has a test, so a change that passes can still remove something that matters/);
  assert.match(agents, /nothing can be published until the change is undone/);
  assert.match(agents, /the next update from the kit copies `test\/` whole/);
  assert.match(agents, /the look in `src\/themes\/` and `src\/styles\/global\.css`/);
  assert.match(flat(read('START-HERE.md')), /The sentences and buttons the kit itself shows, like those on the sign-in page and the RSVP form, are best left as they are: the kit's tests check some of them, and changing one of those stops every publish/);
  assert.doesNotMatch(flat(read('START-HERE.md')), /the kit's tests check them, and changing one stops/);
  // The sign-in door's help sentence, the example the docs give, really is one the tests check.
  assert.match(read('test/help-page.test.mjs'), /Lost your personal link\?/);
});

test('START-HERE and AGENTS.md say to use Workers, never Pages', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const connect = flat(start.slice(start.indexOf('### 8A-2.'), start.indexOf('### 8A-3.')));
  assert.match(connect, /Use Workers, never Pages\./);
  assert.match(flat(read('AGENTS.md')), /- Use Workers, never Pages\./);
});

test('START-HERE\'s Path B publish is split into the normal publish and a list of stops', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const pathB = start.slice(start.indexOf('## Step 8, Path B.'), start.indexOf('**You\'ll see:** The first `npm run deploy`'));
  assert.match(pathB, /\*\*Normal publish\.\*\*/);
  assert.match(pathB, /\*\*If the deploy stops\.\*\*/);
  const stops = pathB.split('**If the deploy stops.**')[1];
  for (const stop of ['behind or ahead of main', 'public, or GitHub can\'t say', 'has a `live` branch', 'Git won\'t open this folder']) {
    assert.match(stops, new RegExp(`\\n   - [^\\n]*${stop.replace(/[.*+?^${}()|[\]\\`]/g, '\\$&')}`), stop);
  }
  // No paragraph of the publish part is a wall of text again.
  const publish = pathB.slice(pathB.indexOf('`npm ci` downloads the exact tools'));
  for (const para of publish.split(/\n\s*\n/)) assert.ok(para.length < 1200, `a paragraph of ${para.length} characters: ${para.slice(0, 80)}`);
});

test('guide 1 says guests with only the guest password have no way in during a flood, and what the hosts can do', { skip: KIT_ONLY }, () => {
  const closed = flat(read('guides/01-setup.md')).split('**A stranger can keep the guest password closed.**')[1]?.split(' - **')[0] ?? '';
  assert.match(closed, /Guests who were given only the guest password, .* have no other way in while it lasts/);
  assert.match(closed, /send a personal link to every household you can/);
  assert.match(closed, /Put a way to reach you, like an email address or phone number, in the bulletin, card or message that carries the guest password/);
});

test('the docs say a site can run on personal links alone, with GUEST_PASSWORD unset', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const step9 = flat(start.slice(start.indexOf('## Step 9.'), start.indexOf('## Step 10.')));
  assert.match(step9, /\*\*Personal links only, if you like\.\*\* The guest password is optional\./);
  assert.match(step9, /set only `ADMIN_PASSWORD` and leave `GUEST_PASSWORD` out/);
  const step13 = flat(start.slice(start.indexOf('## Step 13.'), start.indexOf('## You did it')));
  assert.match(step13, /leave the guest password unset and send only personal links/);
  assert.match(flat(read('guides/01-setup.md')), /The guest password is optional\. A site where every household gets a personal link can leave `GUEST_PASSWORD` unset/);
});

test('guide 6 names the Hindu and Buddhist seasons without weddings', { skip: KIT_ONLY }, () => {
  const events = flat(read('guides/06-rsvp-and-events.md')).split('## Your events')[1];
  for (const season of ['Pitru Paksha', 'Chaturmas', 'Kharmas', 'Vassa']) assert.ok(events.includes(season), season);
});

test('the maintainers release in an order they can follow, with the previews last', { skip: KIT_ONLY }, () => {
  const text = flat(read('CONTRIBUTING.md'));
  const steps = text.split('**Release steps, in this order.**')[1]?.split('### How the two kits are made')[0] ?? '';
  const order = ['**Open the release\'s pull request into `main`,**', '**Run the Cloudflare canary**', '**Merge the pull request**', '**Tag that commit and publish the Release.**', '**Publish the previews last,**'];
  const at = order.map((s) => steps.indexOf(s));
  assert.ok(at.every((i) => i >= 0), `every step is there: ${at}`);
  for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] < at[i], `${order[i - 1]} comes before ${order[i]}`);
  assert.match(steps, /publish it only once that commit's checks have all passed/);
  const previews = text.split('### The static previews')[1];
  assert.match(previews, /from a commit that is already on GitHub's `main` and whose \*\*Check\*\* run finished with every job passed/);
  // A tag ruleset that restricted creations would stop the owner tagging a release at all.
  assert.match(text, /Leave \*\*Restrict creations\*\* unchecked/);
});

test('the wedding sample\'s notes get the UK evening custom right, and name the other seasons and Shabbat on its date', { skip: workspace }, () => {
  // Comments run across lines, so the // that starts each one is read as a space.
  const wedding = flat(variant('wedding', 'event.config.ts').replace(/\n\s*\/\/ ?/g, ' '));
  assert.doesNotMatch(wedding, /separate day and evening guest lists are usual/);
  assert.match(wedding, /day guests come to everything, and evening guests come only to the reception/);
  assert.match(wedding, /Chaturmas/);
  assert.match(wedding, /Vassa/);
  assert.match(wedding, /It is also a Saturday, so a Jewish ceremony would start after nightfall \(guide 6\)/);
  // That is the date the note is about.
  assert.equal(new Date('2027-09-18T12:00:00Z').getUTCDay(), 6);
});

test('a name in another script is taken exactly as the family writes it, never made up by the assistant', { skip: KIT_ONLY }, () => {
  // A Hebrew name is usually the name a child is called to the Torah by, not the English name in Hebrew
  // letters, and the build checks only the letters, so a guessed one goes live in the site's largest type.
  const start = read('START-HERE.md');
  const step3 = flat(start.slice(start.indexOf('## Step 3.'), start.indexOf('## Step 4.')));
  assert.match(step3, /Their name in another script, if you'd like it shown, exactly as your family writes it:/);
  assert.match(step3, /For a Hebrew name, the name they're called to the Torah by, spelled as your rabbi or tutor gave it\./);
  assert.match(step3, /Ask me about anything you'd otherwise have to invent\. Never write a name in another script yourself/);
  assert.doesNotMatch(step3, /Their name in another script, if you'd like it shown: \(optional/);
  const rules = flat(read('AGENTS.md')).split('## The rules')[1]?.split('## How to talk')[0] ?? '';
  assert.match(rules, /\*\*Never make up a name or a word in another script\.\*\* Don't transliterate, translate or guess a name in Hebrew letters or any other script \(`hero\.hebrewName`, `hero\.otherName`\), a Hebrew name, a Torah portion, or candle-lighting and Havdalah times\./);
  assert.match(rules, /Take each one exactly as the owner gives it, or ask\./);
  const guide = flat(read('guides/05-accessibility.md'));
  const step6 = guide.split('6. **Mark other languages.**')[1]?.split('7. **Test on a phone.**')[0] ?? '';
  assert.match(step6, /Give your assistant that name exactly as your family writes it/);
  assert.match(step6, /take its spelling from your rabbi or tutor/);
  assert.match(step6, /an assistant should never make them up or translate them/);
});

test('every host checks the account\'s workers.dev name for a family name, even on a new Cloudflare account', { skip: KIT_ONLY }, () => {
  // Cloudflare may pick that name for a new account by itself, and it sits in every personal link sent.
  const start = read('START-HERE.md');
  const connect = flat(start.slice(start.indexOf('### 8A-2.'), start.indexOf('### 8A-3.')));
  assert.match(connect, /Then check it either way, even if your Cloudflare account is brand new, because Cloudflare may have picked one for you/);
  assert.match(connect, /If any part of it names your family, change it there before you send any links/);
  assert.doesNotMatch(connect, /If you've used Workers before, your account already has one/);
  const pathB = flat(start.slice(start.indexOf('## Step 8, Path B.'), start.indexOf('## Step 9.')));
  assert.match(pathB, /Then check the address it prints either way, even if your Cloudflare account is brand new, because Cloudflare may have picked that name for you\./);
  assert.doesNotMatch(pathB, /If you've used Workers before, check the one/);
  for (const readme of ['README.md', ...(kitWorkspace ? [`${variantsDir}wedding/README.md`] : [])]) {
    const text = flat(readme.startsWith('README') ? read(readme) : readFileSync(readme, 'utf8'));
    assert.match(text, /Check that it holds no family name either, even on a brand-new account, before you send any links/, readme);
    assert.doesNotMatch(text, /so if you already use Cloudflare, check that it holds no family name/, readme);
  }
});

test('a Cloudflare login that reaches more than one account names the site\'s account in wrangler.jsonc first', { skip: KIT_ONLY }, () => {
  // Logging in again changes nothing then, and Wrangler would ask, or fail, which account gets the site and its guest list.
  const start = read('START-HERE.md');
  const pathB = flat(start.slice(start.indexOf('## Step 8, Path B.'), start.indexOf('## Step 9.')));
  assert.match(pathB, /If it lists more than one account, your login reaches all of them, so logging in again won't help\. Add the line `"account_id": /);
  assert.match(pathB, /If it lists more than one account, ask me which one is for this site, and add its id to wrangler\.jsonc as "account_id" before you deploy\./);
  const guide = flat(read('guides/01-setup.md'));
  assert.match(guide, /If it lists more than one account, your login reaches all of them, so add the line `"account_id": /);
  assert.match(guide, /When your login reaches more than one Cloudflare account and `wrangler\.jsonc` has no `account_id`, the deploy stops/);
});

test('an open-reply event without a guest password still takes household replies, and the docs say so', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const step9 = flat(start.slice(start.indexOf('## Step 9.'), start.indexOf('## Step 10.')));
  assert.match(step9, /An event with `openRsvp: true` then gets no shared-password replies/);
  assert.match(flat(read('guides/01-setup.md')), /An event with `openRsvp: true` then gets no shared-password replies/);
  assert.match(flat(read('AGENTS.md')), /an `openRsvp` event gets no shared-password replies, though households with personal links can still reply to it/);
  for (const text of [start, read('guides/01-setup.md'), read('AGENTS.md')]) assert.doesNotMatch(flat(text), /`?openRsvp(: true)?`? event gets no replies/);
});

test('assistants are told never to set a waiver variable, as one of the numbered rules and at the top', { skip: KIT_ONLY }, () => {
  const agents = flat(read('AGENTS.md'));
  const rules = agents.split('## The rules')[1]?.split('## How to talk')[0] ?? '';
  assert.match(rules, /12\. \*\*Never set a variable that gets past a stop\.\*\*/);
  for (const name of ['DEPLOY_OUTSIDE_MAIN', 'DEPLOY_FROM_COMPUTER', 'EXISTING_NAME_CONFIRMED', 'REPO_PRIVATE_CONFIRMED', 'ALLOW_UNKNOWN_BRANCH', 'ALLOW_LIVE_NOT_ON_MAIN', 'KEEP_SAMPLE_WORDS']) {
    assert.ok(rules.includes(`\`${name}\``), name);
  }
  assert.match(agents.split('## What this project is')[0], /Never set a variable that gets past a deploy's stop yourself, even when the message offers one/);
});

test('START-HERE keeps family names out of the repository name and the copy out of synced folders', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const step1 = flat(start.slice(start.indexOf('## Step 1.'), start.indexOf('## Step 2.')));
  assert.match(step1, /like `our-celebration`, with no family names in it/);
  const pathB = flat(start.slice(start.indexOf('## Step 8, Path B.'), start.indexOf('## Step 9.')));
  assert.match(pathB, /Put it in a folder that OneDrive, iCloud Drive, Dropbox or Google Drive doesn't keep in sync/);
  assert.doesNotMatch(pathB, /into your own user folder, like Documents/);
});

test('guide 6 gives Kharmas both its seasons, and an after-midnight event the next day\'s date', { skip: KIT_ONLY }, () => {
  const guide = flat(read('guides/06-rsvp-and-events.md'));
  assert.match(guide, /Kharmas, which comes twice a year, roughly mid-December to mid-January and mid-March to mid-April/);
  assert.match(guide, /An event that starts after midnight, like an after-party at `00:30`, takes the next day's `date`/);
});

test('the samples point to guide 6 for an interfaith calendar without promising one it doesn\'t name', { skip: workspace }, () => {
  for (const kit of ['brit-mitzvah', 'wedding']) {
    const config = flat(variant(kit, 'event.config.ts').replace(/\n\s*\/\/ ?/g, ' '));
    assert.doesNotMatch(config, /the interfaith calendar guide 6 points to/, kit);
    assert.match(config, /on an interfaith calendar \(guide 6, "Your events"\)/, kit);
  }
});

test('the wedding ceremony guide\'s note names a wedding Mass and the Orthodox crowning', { skip: workspace }, () => {
  const guide = flat(variant('wedding', 'content/pages/ceremony-guide.md'));
  assert.match(guide, /a wedding Mass, where guests who aren't Catholic usually come forward for a blessing or stay seated at communion/);
  assert.match(guide, /the crowning at an Orthodox wedding/);
});

test('a release that skips the pull request reaches main only as a commit whose release-check run passed all 8 jobs', { skip: KIT_ONLY }, () => {
  const steps = flat(read('CONTRIBUTING.md')).split('**Release steps, in this order.**')[1]?.split('### How the two kits are made')[0] ?? '';
  assert.match(steps, /A release that doesn't go through a pull request is pushed to `release-check` first, and `main` is moved only to that exact commit, once all 8 jobs of that push's run have passed/);
  // The 8 the docs name are every job the check runs, matrix entries included.
  const yml = parse(read('.github/workflows/check.yml'));
  const jobs = Object.entries(yml.jobs).flatMap(([id, job]) => job.strategy?.matrix?.include?.map((m) => m.name) ?? [id]);
  assert.equal(jobs.length, 8);
  for (const job of jobs) assert.ok(steps.includes(`\`${job}\``), job);
});

test('the CHANGELOG\'s example of a phone number in pairs is one the check doesn\'t pass as a made-up number', { skip: KIT_ONLY }, () => {
  // A 555 number is set aside for examples, so giving one as the newly caught shape shows a number the check lets through.
  assert.doesNotMatch(read('CHANGELOG.md'), /last digits in pairs, like 555/);
  assert.match(flat(read('CHANGELOG.md')), /last digits in pairs, written like `212 xxx xx xx`/);
});

test('guides 1 and 6 describe the reply form and the local database as the site now behaves', { skip: KIT_ONLY }, () => {
  const events = flat(read('guides/06-rsvp-and-events.md'));
  assert.match(events, /a start at `00:00` as "12:00 AM \(the start of Saturday\)"/);
  assert.doesNotMatch(events, /Guests see `00:00` as midnight/);
  assert.match(events, /"Enter the whole phone number, or an email instead\."/);
  assert.match(events, /fills in the form with the name and the answers, but never the email or phone/);
  assert.match(events, /its RSVP page shows no form, even while replies are open/);
  const setup = flat(read('guides/01-setup.md'));
  assert.doesNotMatch(setup, /holds only local test data/);
  assert.match(setup, /which can include a guest list you imported there, never the guest list of your online site/);
  // The docs' example of copy no test pins must not be one a test now pins.
  assert.doesNotMatch(flat(read('CHANGELOG.md')), /others, like the sign-in page's advice to use a private window, aren't/);
});
