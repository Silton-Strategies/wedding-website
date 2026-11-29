// What a host meets while setting up that the site would otherwise take quietly: a terminal whose Git can't
// run, which used to fail over a hundred tests with no word why, a home address left in event.config.ts for an
// event whose address is private, a page that no guest can reach, and a menu order written as a word. Each
// test fails if the host is left with cryptic errors or with no word about a mistake.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../event.config.ts';
import { configWarnings, pageSettingProblems } from '../src/lib/validate.ts';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const checkGit = fileURLToPath(new URL('../scripts/check-git.mjs', import.meta.url));
const windows = process.platform === 'win32';
let home;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'setup-warnings-'));
});
after(() => rmSync(home, { recursive: true, force: true }));

/** A folder holding only Node, like a terminal where only GitHub Desktop's own Git is installed. */
function onlyNode(name) {
  const bin = join(home, name);
  mkdirSync(bin, { recursive: true });
  const node = join(bin, windows ? 'node.exe' : 'node');
  try {
    if (windows) linkSync(process.execPath, node);
    else symlinkSync(process.execPath, node);
  } catch {
    copyFileSync(process.execPath, node);
  }
  return bin;
}

/** Runs the step `npm test` starts with, with only this PATH. */
function gitStep(bin) {
  const env = cleanEnv();
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH') delete env[k];
  return spawnSync(process.execPath, [checkGit], { env: { ...env, PATH: bin }, encoding: 'utf8' });
}

test('npm test stops once, before any test, with what to do, when the terminal has no Git', () => {
  const r = gitStep(onlyNode('no-git'));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /^The kit's tests didn't run, because they need Git\. Git isn't installed for this terminal\. GitHub Desktop keeps its own Git, which a terminal can't use\. Install Git from git-scm\.com/);
  assert.match(r.stderr, /Nothing is wrong with the site itself/);
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
  assert.doesNotMatch(r.stderr, /ENOENT/);
  // With the terminal's own Git, the tests go on with nothing said.
  const fine = spawnSync(process.execPath, [checkGit], { env: cleanEnv(), encoding: 'utf8' });
  assert.equal(fine.status, 0, fine.stderr);
  assert.equal(fine.stderr, '');
});

test('npm test names Git\'s own words when an installed Git can\'t run, as on a Mac before its developer tools', { skip: windows && 'a git made as a script runs only outside Windows' }, () => {
  const bin = onlyNode('stand-in-git');
  writeFileSync(join(bin, 'git'), '#!/bin/sh\necho "xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools), missing xcrun" >&2\nexit 1\n', { mode: 0o755 });
  const r = gitStep(bin);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /Git is installed but can't run here \(Git said: "xcrun: error: invalid active developer path/);
  assert.match(r.stderr, /xcode-select --install/);
});

test('a private address\'s event that still has address lines in event.config.ts is pointed out', () => {
  const event = { slug: 'dinner', title: 'Dinner', date: '2027-05-14', time: '18:30', place: 'At our home', privateAddress: true };
  const said = configWarnings({ ...config, events: [{ ...event, address: ['12 Example Lane', 'Quiet Town'] }] });
  assert.equal(said.length, 1, said.join('\n'));
  assert.match(said[0], /^event\.config\.ts: the event "dinner" has privateAddress: true and also an address\. The site never shows that address/);
  assert.match(said[0], /Delete the address lines from that event and type the address in admin Settings instead/);
  // No address lines, or empty ones, say nothing.
  assert.deepEqual(configWarnings({ ...config, events: [event, { ...event, slug: 'brunch', address: [' '] }] }), []);
});

test('a menu order written as a word stops the build, and a number or nothing doesn\'t', () => {
  for (const typed of ['first', "'2'", 'two']) {
    const said = pageSettingProblems('travel', `title: Travel\nmenu: Travel\norder: ${typed}`);
    assert.equal(said.length, 1, typed);
    assert.match(said[0], new RegExp(`^content/pages/travel\\.md: order: should be a plain number with no quote marks, like order: 2, not ${typed}\\.`));
  }
  for (const typed of ['2', '-1', '10.5', '', '3 # after the FAQ']) assert.deepEqual(pageSettingProblems('travel', `title: Travel\norder: ${typed}`), [], typed);
});

test('a page with no menu line that no other page links to is pointed out, and a linked one is not', () => {
  const site = copySite(join(mkdtempSync(join(tmpdir(), 'setup-warnings-site-')), 'site'));
  const check = () => spawnSync(process.execPath, [join(site, 'scripts/check-config.mjs'), '--test-without-sample-check'], { cwd: site, env: cleanEnv(), encoding: 'utf8' });
  try {
    // A host's copy may have no pages folder at all, since GitHub drops a folder once its last file is gone.
    mkdirSync(join(site, 'content/pages'), { recursive: true });
    writeFileSync(join(site, 'content/pages/hidden-extra.md'), '---\ntitle: Hotels\n---\nThe hotel block is open.\n');
    const lost = check();
    assert.equal(lost.status, 0, lost.stdout + lost.stderr);
    assert.match(lost.stderr, /Warning: content\/pages\/hidden-extra\.md has no menu: line, so the menu has no link to it, and no other page links to it, so guests can't find it\. Add a line like menu: Hotels at its top, or link to \/hidden-extra\/ from another page/);
    writeFileSync(join(site, 'content/pages/hidden-extra.md'), '---\ntitle: Hotels\n---\nThe hotel block is open. [Back to travel](/travel/)\n');
    writeFileSync(join(site, 'content/pages/travel.md'), '---\ntitle: Travel\nmenu: Travel\n---\nSee [the hotels](/hidden-extra/).\n');
    const linked = check();
    assert.equal(linked.status, 0, linked.stdout + linked.stderr);
    assert.doesNotMatch(linked.stderr, /has no menu: line/);
  } finally {
    rmSync(join(site, '..'), { recursive: true, force: true });
  }
});
