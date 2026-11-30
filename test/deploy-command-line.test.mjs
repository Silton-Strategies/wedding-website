// What the check Wrangler runs before it publishes reads beyond wrangler.jsonc. These fail if a web address
// typed on Wrangler's own command line could move a domain or a DNS record to this Worker without asking, if
// another Worker's name or a password typed there could get past the checks on wrangler.jsonc, or if
// `npm run deploy` could publish a build made while a file was changing or from another commit than the one
// its first check approved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { BUILD_PASSED, TESTS_PASSED } from '../scripts/record-tests.mjs';
import { approvalFile } from '../scripts/site-name.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
let home;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'deploy-command-line-'));
});
after(() => rmSync(home, { recursive: true, force: true }));

function run(cmd, args, { cwd = home, env = {} } = {}) {
  const child = spawn(cmd, args, { cwd, env: { ...cleanEnv(), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

// Linux lists each process's command line in /proc, and macOS answers ps. Windows answers only PowerShell,
// whose list test/wrangler-flags-windows.test.mjs reads in a made-up form, so this run of a real one is left
// to the other systems.
const unreadable = process.platform === 'win32' && 'Windows lists command lines only through PowerShell, checked with a made-up list in wrangler-flags-windows.test.mjs';

test('Wrangler started with a web address of its own publishes nothing', { skip: unreadable }, async () => {
  // A stand-in for Wrangler, named like it, that runs its build step the way Wrangler does.
  const wrangler = join(home, 'bin', 'wrangler.mjs');
  mkdirSync(join(home, 'bin'), { recursive: true });
  writeFileSync(wrangler, `import { spawnSync } from 'node:child_process';\nconst r = spawnSync(process.execPath, [${JSON.stringify(script)}, '--from-wrangler', '--built-from', '${'0'.repeat(40)}'], { stdio: 'inherit', env: { ...process.env, WRANGLER_COMMAND: 'deploy' } });\nprocess.exit(r.status ?? 1);\n`);
  for (const [flags, named] of [[['--domain', 'event.example.com'], '--domain'], [['--routes=event.example.com/*'], '--routes'], [['--route', 'event.example.com/*', '--domain', 'x.example.com'], '--domain and --route']]) {
    const r = await run(process.execPath, [wrangler, 'deploy', ...flags]);
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(`Nothing was published, because Wrangler was started with ${named}.`) || r.out.includes(`Nothing was published, because Wrangler was started with ${named.split(' and ').reverse().join(' and ')}.`), r.out);
    assert.match(r.out, /a new one is added in the Cloudflare dashboard, which asks before it changes anything/);
  }
  // Options that get around the checks on wrangler.jsonc, like another Worker's name or a password typed as a variable.
  for (const [flags, named] of [[['--name', 'other-site'], '--name'], [['--var', 'GUEST_PASSWORD:made-up'], '--var'], [['--env=production'], '--env'], [['--keep-vars'], '--keep-vars']]) {
    const r = await run(process.execPath, [wrangler, 'deploy', ...flags]);
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(`Nothing was published, because Wrangler was started with ${named}. Deploy again without it, with npm run deploy and nothing after it.`), r.out);
    assert.match(r.out, /would get around the checks on wrangler\.jsonc/);
    assert.doesNotMatch(r.out, /made-up/);
  }
  // Without them, the check goes on to its other stops, here the tests that never ran on this made-up commit.
  const plain = await run(process.execPath, [wrangler, 'deploy', '--dry-run']);
  assert.equal(plain.code, 1, plain.out);
  assert.doesNotMatch(plain.out, /Wrangler was started with/);
  assert.match(plain.out, /the kit's tests didn't run on this build/);
});

test('npm run deploy publishes nothing when a file changed while the site was being built', async () => {
  const copy = copySite(join(home, 'site'));
  const g = (...a) => execFileSync('git', ['-C', copy, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', copy]);
  g('add', '-A');
  g('commit', '-q', '-m', 'our site');
  const head = g('rev-parse', 'HEAD');
  mkdirSync(join(copy, 'dist'), { recursive: true });
  writeFileSync(join(copy, 'dist', TESTS_PASSED), `${head}\n`);
  writeFileSync(join(copy, 'dist', BUILD_PASSED), 'The build finished.\n');
  const config = join(home, 'wrangler.jsonc');
  writeFileSync(config, JSON.stringify({ name: 'spring-celebration', d1_databases: [{ binding: 'DB', database_name: 'spring-celebration', database_id: '0123abcd-4567-89ab-cdef-0123456789ab' }], vars: { DEMO_MODE: 'false' } }));
  const gate = (built, env = {}) => run(process.execPath, [join(copy, 'scripts/check-config.mjs'), '--from-wrangler', '--built-from', built, '--config', config, '--test-without-sample-check'], { cwd: copy, env: { WRANGLER_COMMAND: 'deploy', npm_lifecycle_event: 'deploy', ...env } });
  // npm run deploy's first check approves the commit it checked, as it does before the build.
  writeFileSync(approvalFile(copy), `${head}\n`);
  const dirty = await gate(`${head}-dirty`);
  assert.equal(dirty.code, 1, dirty.out);
  assert.match(dirty.out, /Nothing was published, because a file changed while the site was being built/);
  assert.equal((await gate(head)).code, 0);
  // A deploy the hosts passed on purpose with uncommitted changes builds with them too.
  assert.equal((await gate(`${head}-dirty`, { DEPLOY_OUTSIDE_MAIN: '1' })).code, 0);
  assert.ok(existsSync(join(copy, 'dist', TESTS_PASSED)));
});

test('npm run deploy publishes only the commit its first check approved, even when a commit is made while it runs', async () => {
  const copy = copySite(join(home, 'moving'));
  const g = (...a) => execFileSync('git', ['-C', copy, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', copy]);
  g('add', '-A');
  g('commit', '-q', '-m', 'our site');
  const checked = g('rev-parse', 'HEAD');
  mkdirSync(join(copy, 'dist'), { recursive: true });
  writeFileSync(join(copy, 'dist', BUILD_PASSED), 'The build finished.\n');
  const config = join(home, 'moving.jsonc');
  writeFileSync(config, JSON.stringify({ name: 'spring-celebration', d1_databases: [{ binding: 'DB', database_name: 'spring-celebration', database_id: '0123abcd-4567-89ab-cdef-0123456789ab' }], vars: { DEMO_MODE: 'false' } }));
  const gate = (built, env = {}) => run(process.execPath, [join(copy, 'scripts/check-config.mjs'), '--from-wrangler', '--built-from', built, '--config', config, '--test-without-sample-check'], { cwd: copy, env: { WRANGLER_COMMAND: 'deploy', npm_lifecycle_event: 'deploy', ...env } });
  // With no approval written down, as when the first check never ran or stopped, nothing goes live.
  writeFileSync(join(copy, 'dist', TESTS_PASSED), `${checked}\n`);
  const unapproved = await gate(checked);
  assert.equal(unapproved.code, 1, unapproved.out);
  assert.match(unapproved.out, /nothing shows that the checks before the build approved this commit/);
  writeFileSync(approvalFile(copy), `${checked}\n`);
  assert.equal((await gate(checked)).code, 0);
  // A commit made while the build ran, built and tested as the build's own, isn't what the first check approved.
  g('commit', '-q', '--allow-empty', '-m', 'made during the deploy');
  const later = g('rev-parse', 'HEAD');
  writeFileSync(join(copy, 'dist', TESTS_PASSED), `${later}\n`);
  for (const env of [{}, { DEPLOY_OUTSIDE_MAIN: '1' }]) {
    const moved = await gate(later, env);
    assert.equal(moved.code, 1, moved.out);
    assert.match(moved.out, /Nothing was published, because this folder moved to another commit while the site was being built and tested\. The checks before the build approved [0-9a-f]{7}, the build is of [0-9a-f]{7}/);
  }
  // A build of the approved commit, from a folder that moved on before Wrangler started, doesn't go live either.
  writeFileSync(join(copy, 'dist', TESTS_PASSED), `${checked}\n`);
  assert.equal((await gate(checked)).code, 1);
});
