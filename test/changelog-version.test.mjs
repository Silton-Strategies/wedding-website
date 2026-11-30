// A family's update starts from the version in their package.json and reads CHANGELOG.md back to it. If the
// newest entry and the version disagree, a copy made today says it holds an older or newer version than it
// does, and its next update skips fixes or lists ones it already has. These fail when a release bumps one
// and not the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { KIT_ONLY } from './support/sample-shape.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('the newest CHANGELOG entry is the version in package.json and package-lock.json', { skip: KIT_ONLY }, () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const headings = [...read('CHANGELOG.md').matchAll(/^## (\S+)\s*$/gm)].map((m) => m[1]);
  assert.ok(headings.length, 'CHANGELOG.md has a version heading');
  assert.match(headings[0], /^\d+\.\d+\.\d+$/, `the newest heading is a version: ${headings[0]}`);
  assert.equal(pkg.version, headings[0], 'package.json');
  assert.equal(lock.version, headings[0], 'package-lock.json');
  assert.equal(lock.packages[''].version, headings[0], 'package-lock.json, its own package');
  // Each version is listed once, newest first, so the update can read back from the top.
  const order = headings.map((h) => h.split('.').map(Number));
  for (let i = 1; i < order.length; i++) {
    const [a, b] = [order[i - 1], order[i]];
    const newer = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    assert.ok(newer > 0, `${headings[i - 1]} comes before ${headings[i]}`);
  }
});

test('an update with no GitHub Release to read stops and tells the owner, and never reads the kit\'s main', { skip: KIT_ONLY }, () => {
  const prompt = /Getting the kit's later improvements[\s\S]*?```text\n([\s\S]*?)```/.exec(read('START-HERE.md'))?.[1];
  assert.ok(prompt, 'START-HERE has the update prompt');
  const flat = prompt.replace(/\s+/g, ' ');
  assert.match(flat, /If the kit has no release yet, stop and tell me\. Don't read its main branch instead\./);
  const agents = read('AGENTS.md').replace(/\s+/g, ' ');
  assert.match(agents, /When the kit has no GitHub Release or `v` tag yet, stop and tell the owner so\. Never fall back to its `main` branch\./);
});

test('an update whose copy is already at the newest release, or past it, stops instead of copying older files over', { skip: KIT_ONLY }, () => {
  const prompt = /Getting the kit's later improvements[\s\S]*?```text\n([\s\S]*?)```/.exec(read('START-HERE.md'))?.[1];
  assert.ok(prompt, 'START-HERE has the update prompt');
  assert.match(prompt.replace(/\s+/g, ' '), /If my version is the same as that release's, or newer, stop and tell me my copy is up to date, and change nothing\./);
});

/** One version's entry in CHANGELOG.md, with its lines joined. */
const entry = (version) => {
  const text = read('CHANGELOG.md');
  const start = text.indexOf(`\n## ${version}\n`);
  assert.ok(start >= 0, `CHANGELOG has ${version}`);
  const end = text.indexOf('\n## ', start + 1);
  return text.slice(start, end < 0 ? text.length : end).replace(/\s+/g, ' ');
};

test('the newest entry tells hosts who build on their own computer the Node floor that package.json holds', { skip: KIT_ONLY }, () => {
  const pkg = JSON.parse(read('package.json'));
  const floor = /^>=(22\.\d+\.\d+) /.exec(pkg.engines.node)?.[1];
  assert.ok(floor, `engines names a Node 22 floor: ${pkg.engines.node}`);
  const todo = entry(pkg.version).split('### What you need to do')[1] ?? '';
  assert.ok(todo.includes(`older than ${floor}`), `What you need to do for ${pkg.version} names Node ${floor}`);
  // The floor came in 1.0.2, so the line has to reach copies that say 1.0.1 or 1.0.0 as well.
  const reach = /Copies that say 1\.0\.1 need this too|If your copy says 1\.0\.1 or 1\.0\.0, also do these, which came in 1\.0\.2:/.exec(todo);
  assert.ok(reach, `${pkg.version} says copies on 1.0.1 need the Node check too`);
  assert.ok(reach[0].startsWith('Copies') || todo.indexOf(`older than ${floor}`) > reach.index, 'the Node check is under the part for 1.0.1 and 1.0.0');
});

test('a 1.0.0 Path A copy sets the build command and the live branch in Cloudflare before it makes live, and is told how to start that build', { skip: KIT_ONLY }, () => {
  // A live branch made before Cloudflare publishes from it can leave the old version online with nothing to merge.
  for (const version of ['1.0.1', JSON.parse(read('package.json')).version]) {
    const todo = entry(version).split('### What you need to do')[1] ?? '';
    const command = todo.indexOf('Set the **Build command** to `npm run build && npm test`');
    const branch = todo.indexOf('set the production branch to `live`');
    const make = todo.indexOf('make a branch named `live` from main');
    assert.ok(command >= 0 && branch > command && make > branch, `${version}: build command, then production branch, then the live branch`);
    assert.match(todo, /If no build of `live` starts within a few minutes, start one/, version);
  }
});

test('the 1.0.1 entry lists only what 1.0.1 held, and the privacy checks that came later are in 1.0.2', { skip: KIT_ONLY }, () => {
  const old = entry('1.0.1');
  for (const later of ['slash', 'wide or Arabic digits', 'named like a picture', 'closing `-->`']) {
    assert.ok(!old.includes(later), `1.0.1 doesn't claim: ${later}`);
    assert.ok(entry('1.0.2').includes(later), `1.0.2 lists: ${later}`);
  }
});

const flat = (text) => text.replace(/\s+/g, ' ');
const root = fileURLToPath(new URL('..', import.meta.url));
const updateSection = () => flat(read('AGENTS.md')).split('**Updating from the kit.**')[1]?.split('Run `npm ci`')[0] ?? '';
const updatePrompt = () => flat(/Getting the kit's later improvements[\s\S]*?```text\n([\s\S]*?)```/.exec(read('START-HERE.md'))?.[1] ?? '');

/** The table of versions that came out on main, each with each kit's commits. */
const earlyVersions = () => {
  const text = read('CHANGELOG.md');
  const start = text.indexOf('\n## Early versions and their commits\n');
  assert.ok(start >= 0, 'CHANGELOG has "Early versions and their commits"');
  const rows = text.slice(start).split('\n').filter((l) => /^\| \d+\.\d+\.\d+ \|/.test(l));
  return rows.map((row) => {
    const [version, ...kits] = row.split('|').slice(1, -1).map((c) => c.trim());
    return { version, kits: kits.map((cell) => [...cell.matchAll(/`([0-9a-f]{7,40})`/g)].map((m) => m[1])) };
  });
};

test('the table of early versions lists, for both kits, the main commits behind each version up to 1.0.6', { skip: KIT_ONLY }, () => {
  const text = read('CHANGELOG.md');
  const header = /\n\| Version \| ([^|]+) \| ([^|]+) \|\n/.exec(text.slice(text.indexOf('## Early versions and their commits')));
  assert.ok(header, 'the table has a header row');
  assert.match(header[1], /`brit-mitzvah-website`/);
  assert.match(header[2], /`wedding-website`/);
  const rows = earlyVersions();
  assert.deepEqual(rows.map((r) => r.version), ['1.0.0', '1.0.1', '1.0.2', '1.0.3', '1.0.4', '1.0.5', '1.0.6'], 'every early version has a row');
  const versions = [...text.matchAll(/^## (\S+)\s*$/gm)].map((m) => m[1]);
  const seen = new Set();
  for (const { version, kits } of rows) {
    assert.ok(versions.includes(version), `${version} has its own entry`);
    assert.equal(kits.length, 2, `${version} has a cell for each kit`);
    for (const commits of kits) {
      assert.ok(commits.length > 0, `${version} names at least one commit for each kit`);
      for (const c of commits) {
        assert.ok(!seen.has(c), `${c} is listed once`);
        seen.add(c);
      }
    }
  }
  // The entries send readers to the table, so the link has to land on it.
  for (const version of ['1.0.3', JSON.parse(read('package.json')).version]) {
    assert.ok(entry(version).includes('(#early-versions-and-their-commits)'), `${version} links to the table`);
  }
});

test('a copy made from a 1.0.6 commit whose tests fail is told to update, though its version is the newest', { skip: KIT_ONLY }, () => {
  // Each kit's first 1.0.6 commit fails npm test on Node 23 and newer, so it never publishes on Cloudflare or
  // deploys with Node 24, and an update that went by the version alone would call that copy up to date.
  const row = earlyVersions().find((r) => r.version === '1.0.6');
  assert.deepEqual(row?.kits, [['ecfb96a', '01aacfe'], ['b5788d3', '5296c00']]);
  const text = read('CHANGELOG.md');
  const line = text.split('\n').find((l) => l.startsWith('| 1.0.6 |'));
  for (const sha of ['ecfb96a', 'b5788d3']) assert.match(line, new RegExp(`\`${sha}\` \\(broken: `), sha);
  for (const sha of ['01aacfe', '5296c00']) assert.doesNotMatch(line, new RegExp(`\`${sha}\` \\(broken`), sha);
  assert.match(flat(text.slice(text.indexOf('## Early versions and their commits'))), /A copy that started from one isn't up to date, even when its version is the same as the newest release's/);
  const todo = entry('1.0.7').split('### What you need to do')[1] ?? '';
  assert.match(todo, /If your copy says 1\.0\.6 and started from `ecfb96a` in the bar or bat mitzvah kit or `b5788d3` in the wedding kit, update it to 1\.0\.7\./);
  assert.match(updatePrompt(), /The one exception is a copy that started from a kit commit that the table at the end of the kit's CHANGELOG\.md marks as broken \(find that commit as below\)\. That copy isn't up to date even when its version equals the release's, so go on with the update\./);
  assert.match(updateSection(), /The one exception is a copy that started from a kit commit that the table under "Early versions and their commits" in that release's `CHANGELOG\.md` marks as broken/);
});

test('the CHANGELOG never says when the kit started having GitHub Releases', { skip: KIT_ONLY }, () => {
  // The maintainers publish Releases on GitHub, outside this file, so a sentence that dates them turns false the
  // day a Release is or isn't published, and an update would go looking for a Release that isn't there.
  const text = flat(read('CHANGELOG.md'));
  assert.doesNotMatch(text, /before the kit had (GitHub )?Releases/i);
  assert.doesNotMatch(text, /(first|since the) (GitHub )?Release\b/i);
});

test('where this clone has the kit\'s history, each listed commit has its version in package.json, oldest first', { skip: KIT_ONLY }, (t) => {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const has = (sha) => {
    try { return git('cat-file', '-t', sha) === 'commit'; } catch { return false; }
  };
  const rows = earlyVersions();
  let checked = 0;
  for (const column of [0, 1]) {
    const commits = rows.flatMap((r) => r.kits[column].map((sha) => ({ sha, version: r.version })));
    // GitHub's check fetches only the newest commit, and the maintainers' workspace has its own history,
    // so a column is checked only where every one of its commits is here.
    if (!commits.every(({ sha }) => has(sha))) continue;
    for (const [i, { sha, version }] of commits.entries()) {
      assert.equal(JSON.parse(git('show', `${sha}:package.json`)).version, version, sha);
      if (i > 0) assert.equal(spawnSync('git', ['-C', root, 'merge-base', '--is-ancestor', commits[i - 1].sha, sha]).status, 0, `${commits[i - 1].sha} comes before ${sha}`);
    }
    checked++;
  }
  if (!checked) t.skip('this clone doesn\'t hold the kit\'s earlier commits');
});

test('an update finds where the copy started from its first commit, with the version and the table as fallbacks', { skip: KIT_ONLY }, () => {
  const agents = updateSection();
  assert.match(agents, /`git rev-list --max-parents=0 HEAD`/);
  assert.match(agents, /`git rev-parse <commit>\^\{tree\}`/);
  // `%t` is the short tree hash, so it never equals the full one `rev-parse` prints and no tree would match.
  assert.match(agents, /`git log --format='%h %T' main` in the kit's clone/);
  assert.doesNotMatch(agents, /%t\b/);
  assert.match(agents, /go by the `version` in the copy's first commit, or else in its `package\.json`/);
  assert.match(agents, /the table under "Early versions and their commits" at the end of the kit's `CHANGELOG\.md`/);
  assert.match(agents, /the files you copy still come only from the release/);
  assert.match(agents, /Tell the owner which commit you start from/);
  // A copy whose version names several kit commits must not have every kit change shown as the owner's own edit.
  assert.doesNotMatch(agents, /treat every difference from the new release as possibly their own edit/);
  const prompt = updatePrompt();
  assert.match(prompt, /my copy's first commit, the one Use this template made, holds the same files as one commit in the kit's history/);
  assert.match(prompt, /If none matches, use my version and the table at the end of the kit's CHANGELOG\.md\./);
  assert.match(prompt, /Reading the kit's history for this is fine, but copy files only from the release\./);
  // Finding the starting point comes before the comparison it feeds.
  assert.ok(prompt.indexOf('first commit') < prompt.indexOf('Then compare my copy with that release'));
});

test('the update\'s list names every file and folder the kit has at its top level', { skip: KIT_ONLY }, (t) => {
  let files;
  try {
    files = execFileSync('git', ['-C', root, 'ls-files', '--full-name', '.'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return t.skip('git isn\'t here to list the kit\'s files');
  }
  const prefix = execFileSync('git', ['-C', root, 'rev-parse', '--show-prefix'], { encoding: 'utf8' }).trim();
  const top = [...new Set(files.split('\n').filter(Boolean).map((f) => f.slice(prefix.length).split('/')[0]))];
  assert.ok(top.includes('package.json'), 'the list holds the kit\'s files');
  const agents = updateSection();
  for (const name of top) assert.ok(agents.includes(`\`${name}\``) || agents.includes(`\`${name}/\``), `"Updating from the kit" says what to do with ${name}`);
});

test('a copy made from 1.0.0 is told to read every page again, because its sample had other places', { skip: KIT_ONLY }, () => {
  const todo = entry('1.0.3').split('### What you need to do')[1] ?? '';
  assert.match(todo, /If your copy says 1\.0\.0, read every page of your site again after updating\./);
  assert.match(todo, /The kit's first sample, which some of those copies started from, used other made-up places/);
});

test('the issue forms in a family\'s copy say who an issue reaches there, and link to the kit\'s own Issues pages', { skip: KIT_ONLY }, () => {
  const config = parse(read('.github/ISSUE_TEMPLATE/config.yml'));
  const urls = config.contact_links.map((l) => l.url);
  for (const kit of ['brit-mitzvah-website', 'wedding-website']) {
    assert.ok(urls.includes(`https://github.com/Silton-Strategies/${kit}/issues`), `a link to the ${kit} Issues page`);
  }
  for (const name of ['bug_report.md', 'question.md', 'feature_request.md']) {
    assert.match(flat(read(`.github/ISSUE_TEMPLATE/${name}`)), /In your own copy, an issue reaches only the people with access to it, never the kit's maintainers\./, name);
  }
});

test('the test household comes off the list before the real import', { skip: KIT_ONLY }, () => {
  const start = read('START-HERE.md');
  const step11 = flat(start.slice(start.indexOf('## Step 11.'), start.indexOf('## Step 12.')));
  assert.match(step11, /9\. Take your test household off the list before step 12\./);
  assert.doesNotMatch(step11, /If you'd rather not be on the list/);
  const step12 = flat(start.slice(start.indexOf('## Step 12.'), start.indexOf('## Step 13.')));
  assert.match(step12, /^## Step 12\. Bring in your guest list \*\*Do this:\*\* First check that your test household from step 11 is off the \*\*Guest list\*\* page/);
});

test('a pull request into live warns when the site still holds the sample, with the words check-config prints', { skip: KIT_ONLY }, () => {
  const steps = parse(read('.github/workflows/check.yml')).jobs.check.steps;
  const step = steps.find((s) => /github\.base_ref == 'live'/.test(s.if ?? ''));
  assert.ok(step, 'the check job has a step for pull requests into live');
  assert.match(step.if, /github\.event_name == 'pull_request'/);
  assert.equal(step.shell, 'bash');
  const said = /grep -q '([^']+)'/.exec(step.run)?.[1];
  assert.ok(said && read('scripts/check-config.mjs').includes(`console.warn(\`${said}.`), 'the step looks for the line check-config prints');
  assert.match(step.run, /::warning::/);
  assert.match(flat(read('START-HERE.md')), /A green check can still carry a warning that starts "Not ready to publish yet"/);
  // Run as GitHub runs it, on this folder, which holds the sample.
  if (process.platform === 'win32') return;
  const temp = mkdtempSync(join(tmpdir(), 'live-check-'));
  try {
    const res = spawnSync('bash', ['-eo', 'pipefail', '-c', step.run], { cwd: root, encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: temp } });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /::warning::Not ready to publish yet\./);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('SECURITY.md says which spellings of a door\'s address reach it', { skip: KIT_ONLY }, () => {
  const text = flat(read('SECURITY.md'));
  assert.doesNotMatch(text, /Any other spelling of those addresses is refused and counts nothing/);
  assert.match(text, /An address that the web's own rules read as one of those, like `\/\.\/sign-in\/`, reaches that same door\./);
  // That is what the site gets: the address it's sent comes already read that way.
  assert.equal(new URL('https://event.example/./sign-in/').pathname, '/sign-in/');
  assert.equal(new URL('https://event.example//sign-in/').pathname, '//sign-in/');
});
