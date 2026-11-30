// A family's update starts from the version in their package.json and reads CHANGELOG.md back to it. If the
// newest entry and the version disagree, a copy made today says it holds an older or newer version than it
// does, and its next update skips fixes or lists ones it already has. These fail when a release bumps one
// and not the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.match(todo, /Copies that say 1\.0\.1 need this too/);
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
