// package.json's engines line is the Node version the kit promises hosts. A package update can quietly need a
// newer one, as Astro did when it stopped building on Node 22 before 22.23.4, and then a host on the version
// the kit allows gets an install warning and a build that refuses to start. This reads package-lock.json and
// fails when any package npm installs on Linux, macOS or Windows needs a newer Node than the engines line
// allows, so the line, scripts/check-config.mjs and the docs are raised together before a release.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));

/** The systems hosts and GitHub's check use. A package only for another one, like wasm32-wasi, never installs. */
const PLATFORMS = ['linux', 'darwin', 'win32'].flatMap((os) => ['x64', 'arm64'].map((cpu) => ({ os, cpu })));

const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * Turns an npm version range into sets of [lowest, below] pairs, where a version matches a set when it is at
 * least lowest and less than below (null for no limit). Anything it can't read throws, so a range written in
 * a new way fails the test instead of passing unchecked.
 */
function parseRange(range) {
  return range.split('||').map((set) => {
    const text = set.trim().replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1');
    const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(text);
    const tokens = hyphen ? [`>=${hyphen[1]}`, `<=${hyphen[2]}`] : text.split(/\s+/).filter(Boolean);
    let lo = [0, 0, 0];
    let hi = null;
    const atLeast = (v) => { if (cmp(v, lo) > 0) lo = v; };
    const below = (v) => { if (!hi || cmp(v, hi) < 0) hi = v; };
    for (const token of tokens) {
      const m = /^(>=|<=|>|<|=|\^|~)?v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-[\w.]+)?$/.exec(token);
      if (!m) throw new Error(`a Node range this test can't read: ${range}`);
      const op = m[1] ?? '';
      const parts = [m[2], m[3], m[4]].map((p) => (p === undefined || /[xX*]/.test(p) ? null : Number(p)));
      const given = parts.findIndex((p) => p === null);
      const known = given === -1 ? 3 : given;
      const v = parts.map((p) => p ?? 0);
      // The first version past the part that was written: 20 → 21.0.0, 20.19 → 20.20.0, 1.2.3 → 1.2.4.
      const next = (at) => v.map((p, i) => (i < at ? p : i === at ? p + 1 : 0));
      if (known === 0) continue;
      if (op === '>=') atLeast(v);
      else if (op === '>') atLeast(known === 3 ? next(2) : next(known - 1));
      else if (op === '<') below(v);
      else if (op === '<=') below(known === 3 ? next(2) : next(known - 1));
      else if (op === '^') {
        atLeast(v);
        const first = v.findIndex((p, i) => p !== 0 || i === known - 1);
        below(next(Math.min(first, known - 1)));
      } else if (op === '~') {
        atLeast(v);
        below(next(known >= 2 ? 1 : 0));
      } else {
        atLeast(v);
        below(next(known - 1));
      }
    }
    return [lo, hi];
  });
}

const allows = (sets, v) => sets.some(([lo, hi]) => cmp(v, lo) >= 0 && (!hi || cmp(v, hi) < 0));

function installsOn(list, value) {
  if (!list?.length) return true;
  if (list.includes(`!${value}`)) return false;
  const wanted = list.filter((x) => !x.startsWith('!'));
  return !wanted.length || wanted.includes(value);
}

/** The lock's packages that npm installs somewhere hosts work, with the Node range each one needs. */
function installedRanges(lockFile) {
  const entries = Object.entries(lockFile.packages).filter(([path]) => path);
  const nameOf = (path, entry) => entry.name ?? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
  const skipped = new Set(entries.filter(([, e]) => !PLATFORMS.some((p) => installsOn(e.os, p.os) && installsOn(e.cpu, p.cpu))).map(([path]) => path));
  // An optional package with no system of its own, like a runtime only the wasm32-wasi build loads, installs
  // only when something that installs asks for it.
  for (let changed = true; changed;) {
    changed = false;
    for (const [path, entry] of entries) {
      if (!entry.optional || skipped.has(path)) continue;
      const name = nameOf(path, entry);
      const askers = Object.entries(lockFile.packages).filter(([, e]) => [e.dependencies, e.optionalDependencies, e.peerDependencies].some((d) => d && name in d));
      if (askers.length && askers.every(([p]) => skipped.has(p))) {
        skipped.add(path);
        changed = true;
      }
    }
  }
  return entries.filter(([path, e]) => !skipped.has(path) && e.engines?.node).map(([path, e]) => ({ name: `${nameOf(path, e)}@${e.version}`, range: e.engines.node }));
}

/** Every package whose Node range leaves out a version that the engines line allows, with the first such version. */
function tooNarrow(engines, ranges) {
  const ours = parseRange(engines);
  const problems = [];
  for (const { name, range } of ranges) {
    const theirs = parseRange(range);
    // A version the engines line allows but this package doesn't starts where one of the line's own ranges
    // starts or where one of the package's ranges ends, so checking those versions finds any there is.
    const edges = [...ours.map(([lo]) => lo), ...theirs.map(([, hi]) => hi).filter(Boolean)].sort(cmp);
    const missed = edges.find((v) => allows(ours, v) && !allows(theirs, v));
    if (missed) problems.push(`${name} needs Node ${range}, and the engines line allows ${missed.join('.')}`);
  }
  return problems;
}

test('reads the Node ranges packages use the way npm does', () => {
  const r = (range, v) => allows(parseRange(range), v.split('.').map(Number));
  assert.ok(r('>=22.23.4 <23 || >=23.6', '22.23.4'));
  assert.ok(!r('>=22.23.4 <23 || >=23.6', '22.23.3'));
  assert.ok(!r('>=22.23.4 <23 || >=23.6', '23.5.9'));
  assert.ok(r('>=22.23.4 <23 || >=23.6', '26.1.0'));
  assert.ok(r('^20.19.0 || >=22.12.0', '22.12.0') && !r('^20.19.0 || >=22.12.0', '21.0.0'));
  assert.ok(r('^20.9.0', '20.20.0') && !r('^20.9.0', '22.0.0'));
  assert.ok(r('20 || >=22', '20.5.1') && !r('20 || >=22', '21.1.0'));
  assert.ok(r('>= 20.12.0', '20.12.0') && !r('>= 20.12.0', '20.11.9'));
  assert.ok(r('4.x || >=6.0.0', '4.9.0') && !r('4.x || >=6.0.0', '5.0.0'));
  assert.ok(r('~14.13', '14.13.5') && !r('~14.13', '14.14.0'));
  assert.ok(r('>=10.5.0', '24.0.0') && r('*', '24.0.0'));
  assert.throws(() => parseRange('node lts'));
});

test('a package that needs a newer Node than the engines line is found, and one only for another system is not', () => {
  const sample = {
    packages: {
      '': { engines: { node: '>=22.18 <23 || >=23.6' } },
      'node_modules/builder': { version: '1.0.0', engines: { node: '>=22.23.4' }, dependencies: { 'wasm-binding': '1' } },
      'node_modules/later-major': { version: '1.0.0', engines: { node: '^22.18.0 || >=24.2' } },
      'node_modules/wasm-binding': { version: '1.0.0', optional: true, cpu: ['wasm32'], engines: { node: '>=30' }, dependencies: { 'wasm-runtime': '1' } },
      'node_modules/wasm-runtime': { version: '1.0.0', optional: true, engines: { node: '>=30' } },
      'node_modules/fine': { version: '1.0.0', engines: { node: '>=18' } },
    },
  };
  const problems = tooNarrow(sample.packages[''].engines.node, installedRanges(sample));
  assert.deepEqual(problems, [
    'builder@1.0.0 needs Node >=22.23.4, and the engines line allows 22.18.0',
    'later-major@1.0.0 needs Node ^22.18.0 || >=24.2, and the engines line allows 23.6.0',
  ]);
});

test('every package npm installs on Linux, macOS or Windows works on every Node the engines line allows', () => {
  assert.equal(lock.packages[''].engines?.node, pkg.engines.node, 'package-lock.json has the same engines line as package.json');
  const ranges = installedRanges(lock);
  assert.ok(ranges.some((r) => r.name.startsWith('astro@')), 'Astro is among the packages checked');
  assert.ok(!ranges.some((r) => /wasm32-wasi/.test(r.name)), 'packages only for wasm32-wasi are left out');
  assert.deepEqual(tooNarrow(pkg.engines.node, ranges), []);
});
