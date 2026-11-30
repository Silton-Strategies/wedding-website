// Hosts build and deploy from Windows and Macs too, nodejs.org offers them the newest LTS Node, which can be
// newer than .node-version, and package.json still lets them use Node 22. The kit's own two repositories check
// each of these before each release, including that `npm run dev` starts, since START-HERE has hosts try the
// site that way. A family's private copy skips them, since Windows and macOS minutes count double and ten
// times against its free allowance. These fail if a job or its dev server check goes, or if a family's copy
// starts running one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { KIT_ONLY } from './support/sample-shape.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const KITS = ['Silton-Strategies/brit-mitzvah-website', 'Silton-Strategies/wedding-website'];
// A family's copy may delete the workflow, so it's read only where these tests run.
const yml = KIT_ONLY ? {} : parse(readFileSync(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8'));

/** Works out a job's condition for a repository, for the one form these jobs use: == on the repository, joined by ||. */
function runsIn(expression, repository) {
  const parts = expression.replace(/^\$\{\{|\}\}$/g, '').split('||').map((p) => p.trim());
  return parts.some((p) => {
    const m = /^github\.repository == '([^']+)'$/.exec(p);
    assert.ok(m, `a condition this test can't read: ${expression}`);
    return m[1] === repository;
  });
}

test('the kit\'s own repositories also run the tests on Windows and macOS with each Node a host there may have, and a family\'s copy skips them', { skip: KIT_ONLY }, () => {
  const mac = yml.jobs.macos;
  assert.equal(mac['runs-on'], 'macos-latest');
  // START-HERE offers hosts Node 24 or the newest LTS, and says the kit is tested on both. A host on a Windows
  // computer or a Mac may have either, so each of those runs both, and Windows also runs the oldest Node 22
  // that package.json allows. Each run has its own name, which the ruleset on main requires (CONTRIBUTING.md).
  const setup = (job) => job.steps.find((s) => s.uses?.startsWith('actions/setup-node@')).with;
  const floor = /^>=(22\.\d+\.\d+)/.exec(pkg.engines.node)?.[1];
  const runs = (job) => job.strategy.matrix.include.map((m) => [m.name, m['node-version'] ?? `file ${m['node-version-file']}`]);
  assert.deepEqual(runs(yml.jobs.windows), [['windows', 'lts/*'], ['windows-node-version', 'file .node-version'], ['windows-node-22', floor]]);
  assert.deepEqual(runs(mac), [['macos', 'lts/*'], ['macos-node-version', 'file .node-version']]);
  for (const job of [mac, yml.jobs.windows]) {
    assert.equal(job.name, '${{ matrix.name }}');
    assert.equal(setup(job)['node-version'], '${{ matrix.node-version }}');
    assert.equal(setup(job)['node-version-file'], '${{ matrix.node-version-file }}');
  }
  const contributing = readFileSync(new URL('../CONTRIBUTING.md', import.meta.url), 'utf8');
  for (const name of [...runs(yml.jobs.windows), ...runs(mac)].map(([n]) => n)) assert.ok(contributing.includes(`\`${name}\``), `CONTRIBUTING's ruleset names ${name}`);
  assert.equal(setup(yml.jobs.check)['node-version-file'], '.node-version');
  assert.equal(readFileSync(new URL('../.node-version', import.meta.url), 'utf8').trim(), '24');
  const lts = yml.jobs['newest-lts'];
  assert.equal(lts.steps.find((s) => s.uses?.startsWith('actions/setup-node@')).with['node-version'], 'lts/*');
  for (const job of [mac, lts]) {
    assert.ok(job.steps.some((s) => s.run === 'npm test'));
    for (const repository of KITS) assert.equal(runsIn(job.if, repository), true, repository);
    assert.equal(runsIn(job.if, 'example-family/spring-party'), false);
  }
});

test('the kit\'s own repositories also run the tests on the oldest Node 22 that package.json allows', { skip: KIT_ONLY }, () => {
  const job = yml.jobs['node-22'];
  assert.ok(job, 'a node-22 job');
  const floor = /^>=(22\.\d+(?:\.\d+)?)(?= |$)/.exec(pkg.engines.node)?.[1];
  assert.ok(floor, pkg.engines.node);
  assert.equal(String(job.steps.find((s) => s.uses?.startsWith('actions/setup-node@')).with['node-version']), floor);
  assert.ok(job.steps.some((s) => s.run === 'npm test'));
  for (const repository of KITS) assert.equal(runsIn(job.if, repository), true, repository);
  assert.equal(runsIn(job.if, 'example-family/spring-party'), false);
});

test('every job that runs the tests also checks that npm run dev starts', { skip: KIT_ONLY }, () => {
  for (const [name, job] of Object.entries(yml.jobs)) {
    assert.ok(job.steps.some((s) => s.run === 'npm run check:dev'), name);
  }
});
