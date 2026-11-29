// Hosts build and deploy from Macs too, and nodejs.org offers them the newest LTS Node, which can be newer
// than .node-version. The kit's own two repositories check both before each release, while a family's private
// copy skips them, since macOS minutes count ten times against its free allowance. These fail if either job
// goes, or if a family's copy starts running it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const KITS = ['Silton-Strategies/brit-mitzvah-website', 'Silton-Strategies/wedding-website'];
const yml = parse(readFileSync(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8'));

/** Works out a job's condition for a repository, for the one form these jobs use: == on the repository, joined by ||. */
function runsIn(expression, repository) {
  const parts = expression.replace(/^\$\{\{|\}\}$/g, '').split('||').map((p) => p.trim());
  return parts.some((p) => {
    const m = /^github\.repository == '([^']+)'$/.exec(p);
    assert.ok(m, `a condition this test can't read: ${expression}`);
    return m[1] === repository;
  });
}

test('the kit\'s own repositories also run the tests on macOS and on the newest LTS Node, and a family\'s copy skips both', () => {
  const mac = yml.jobs.macos;
  assert.equal(mac['runs-on'], 'macos-latest');
  assert.equal(mac.steps.find((s) => s.uses?.startsWith('actions/setup-node@')).with['node-version-file'], '.node-version');
  const lts = yml.jobs['newest-lts'];
  assert.equal(lts.steps.find((s) => s.uses?.startsWith('actions/setup-node@')).with['node-version'], 'lts/*');
  for (const job of [mac, lts]) {
    assert.ok(job.steps.some((s) => s.run === 'npm test'));
    for (const repository of KITS) assert.equal(runsIn(job.if, repository), true, repository);
    assert.equal(runsIn(job.if, 'example-family/spring-party'), false);
  }
});
