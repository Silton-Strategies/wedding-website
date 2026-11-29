// The made-up host copies in host-copy.test.mjs each build the site and run the whole suite, and on a busy
// machine one took 330 s and two ran out of a 600 s limit. A limit that tight, or every copy running on
// Windows, turns the kit's required checks red with nothing wrong in the kit, and a release can't merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, SLOWEST_SEEN_MS, WINDOWS_SHAPES, shapePlan } from './support/host-shapes.mjs';

const CORES = [1, 2, 3, 4, 8, 64];

test('Linux and macOS build every host copy, each with several times the slowest time seen', () => {
  for (const platform of ['linux', 'darwin']) for (const cpus of CORES) {
    const plan = shapePlan({ platform, cpus });
    assert.deepEqual(plan.shapes, Object.keys(SHAPES), `${platform}, ${cpus} cores`);
    assert.ok(plan.limit >= 3 * SLOWEST_SEEN_MS, `${platform}, ${cpus} cores: ${plan.limit} ms`);
  }
});

test('Windows builds a few host copies side by side, with more time for each than Linux gives', () => {
  for (const shape of WINDOWS_SHAPES) assert.ok(shape in SHAPES, shape);
  for (const cpus of CORES) {
    const plan = shapePlan({ platform: 'win32', cpus });
    assert.ok(plan.shapes.length >= 1, `${cpus} cores`);
    // At most one round, so a slow copy there never waits behind another.
    assert.ok(plan.shapes.length <= plan.concurrency, `${cpus} cores: ${plan.shapes.join(', ')}`);
    assert.ok(plan.limit > shapePlan({ platform: 'linux', cpus }).limit, `${cpus} cores`);
  }
});

test('a machine with fewer cores gives each host copy at least as much time', () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    const limits = CORES.map((cpus) => shapePlan({ platform, cpus }).limit);
    for (let i = 1; i < limits.length; i++) assert.ok(limits[i - 1] >= limits[i], `${platform}: ${limits.join(', ')}`);
  }
});
