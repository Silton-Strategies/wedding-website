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
