// Every run of GitHub's check counts against a private copy's free minutes. These fail if one change is
// checked again on live, or a pull request's own merge into a family's main again, or the weekly run in a
// family's copy, or if pull requests stop being checked. The kit's own two repositories check every push to main, merges too, because new sites are
// copied from main as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { KIT_ONLY } from './support/sample-shape.mjs';

test('the check runs on pull requests and on pushes to main, but not again for a family\'s merged pull request or for live', { skip: KIT_ONLY }, () => {
  const yml = parse(readFileSync(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8'));
  assert.ok('pull_request' in yml.on);
  assert.deepEqual(yml.on.push.branches, ['main', 'release-check']);
  // Read as YAML, so a "#" in the condition can't quietly cut it short as a comment.
  assert.equal(yml.jobs.check.if, "${{ github.repository == 'Silton-Strategies/brit-mitzvah-website' || github.repository == 'Silton-Strategies/wedding-website' || github.event_name == 'pull_request' || (github.event_name == 'push' && github.ref == 'refs/heads/main' && !startsWith(github.event.head_commit.message, 'Merge pull request #')) }}");
});
