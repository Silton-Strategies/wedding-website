// A new site is copied from the kit's main as it is, so a merge that breaks main must show a red X there,
// while a family's private copy skips the check on its own merges to save its free minutes. These fail if
// the kit's main stops being checked after a merge, if a family's copy starts checking its merges again or
// spends minutes on the weekly run, or if the time limit no longer fits a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { KIT_ONLY } from './support/sample-shape.mjs';

const KITS = ['Silton-Strategies/brit-mitzvah-website', 'Silton-Strategies/wedding-website'];
const yml = KIT_ONLY ? {} : parse(readFileSync(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8'));

/**
 * Works out one of the check job's GitHub expressions for a repository and a push, for the few forms the
 * job uses: == and != on the repository and the branch, startsWith on the commit's message, !, &&, || and parentheses.
 */
function evaluate(expression, { repository, event = 'push', message = '', ref = 'refs/heads/main' }) {
  const js = expression.replace(/^\$\{\{|\}\}$/g, '')
    .replace(/github\.event_name/g, JSON.stringify(event))
    .replace(/github\.ref\b/g, JSON.stringify(ref))
    .replace(/github\.repository/g, JSON.stringify(repository))
    .replace(/startsWith\(github\.event\.head_commit\.message, '([^']*)'\)/g, (_, start) => String(message.startsWith(start)))
    .replace(/'([^']*)'/g, (_, s) => JSON.stringify(s));
  assert.match(js, /^[\s"\w/.#-]*(?:(?:==|!=|&&|\|\||[!()])[\s"\w/.#-]*)*$/, `an expression this test can't read: ${expression}`);
  return Function(`return (${js});`)();
}

test('a merge into main is checked in the kit\'s own repositories, and skipped in a family\'s copy', { skip: KIT_ONLY }, () => {
  const merge = { message: 'Merge pull request #12 from someone/fix' };
  for (const repository of KITS) {
    assert.equal(evaluate(yml.jobs.check.if, { repository, ...merge }), true, repository);
    assert.equal(evaluate(yml.jobs.check.if, { repository, message: 'Fix a page' }), true, repository);
  }
  const family = 'example-family/spring-party';
  assert.equal(evaluate(yml.jobs.check.if, { repository: family, ...merge }), false);
  assert.equal(evaluate(yml.jobs.check.if, { repository: family, message: 'Fix a page' }), true);
  assert.equal(evaluate(yml.jobs.check.if, { repository: family, event: 'pull_request', ...merge }), true);
});

test('a push to release-check runs every job in the kit\'s own repositories, and none in a family\'s copy', { skip: KIT_ONLY }, () => {
  // The kit's repositories check a release there before main is moved to it, so every job the ruleset on
  // main requires has to run. A family's copy may have a branch of that name by chance, and pays for each run.
  assert.ok(yml.on.push.branches.includes('release-check'), 'a push to release-check starts the check');
  const ref = 'refs/heads/release-check';
  for (const repository of KITS) {
    for (const [name, job] of Object.entries(yml.jobs)) assert.equal(evaluate(job.if, { repository, ref, message: 'Release 1.0.7' }), true, `${repository}: ${name}`);
  }
  const family = 'example-family/spring-party';
  for (const [name, job] of Object.entries(yml.jobs)) assert.equal(evaluate(job.if, { repository: family, ref, message: 'Fix a page' }), false, name);
  // A push there and the push that later moves main to the same commit are kept apart, so neither cancels the other.
  assert.match(yml.concurrency.group, /github\.ref\b/);
});

test('the weekly run checks the kit\'s own repositories, and every job skips it in a family\'s copy', { skip: KIT_ONLY }, () => {
  assert.ok(yml.on.schedule?.length, 'the check has a schedule');
  for (const repository of KITS) assert.equal(evaluate(yml.jobs.check.if, { repository, event: 'schedule' }), true, repository);
  const family = 'example-family/spring-party';
  for (const [name, job] of Object.entries(yml.jobs)) {
    assert.equal(evaluate(job.if, { repository: family, event: 'schedule' }), false, name);
  }
});

test('the check job\'s time limit leaves a family\'s single run room, and fits the kit\'s longer run', { skip: KIT_ONLY }, () => {
  const limit = (repository) => Number(evaluate(String(yml.jobs.check['timeout-minutes']), { repository }));
  // A family's copy runs the tests once, in a few minutes.
  assert.ok(limit('example-family/spring-party') >= 20, `${limit('example-family/spring-party')}`);
  // The kit's own repositories also run them inside each sample site shape, about 20 minutes on a busy machine.
  for (const repository of KITS) assert.ok(limit(repository) >= 40, `${repository}: ${limit(repository)}`);
});
