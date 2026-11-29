// The privacy check asks GitHub as a stranger would, with none of the computer's sign-ins. On an office or
// school network GitHub is reached only through a proxy, or with certificates the network adds, and without
// those settings every deploy there stops at the privacy check. These fail if Git's own proxy setting is left
// out again, if a sign-in in the same settings file comes back in, if a setting with a backslash or quote in
// it, like a Windows path, is copied in a way Git reads differently or can't read, if a proxy's own request
// for a password is taken for a private repository, or if GitHub's API stops going through HTTPS_PROXY.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { cleanEnv } from './support/site-copy.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const REPO = 'example-family/garden-party';
let dir;
let files;
let config;
let github;
const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deploy-network-'));
  files = mkdtempSync(join(tmpdir(), 'deploy-network-files-'));
  // A folder whose path reads like a GitHub address, so the check knows which repository to ask about.
  const remote = join(files, 'github.com', `${REPO}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  config = join(files, 'wrangler.jsonc');
  writeFileSync(config, `{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(files, { recursive: true, force: true });
});

/** A deploy check with the given environment, and no proxy but the ones a test names. */
function deploy(env) {
  const child = spawn(process.execPath, [script, '--test-without-sample-check', '--deploy', '--config', config], { cwd: dir, env: { ...cleanEnv(), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

/**
 * A proxy on 127.0.0.1 that records what passes through it. It sends plain web requests on to where they were
 * going, or answers every one with `refuse`, and turns down every tunnel, as for an address it won't reach.
 */
async function proxy({ refuse } = {}) {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({ url: req.url, authorization: req.headers.authorization, agent: req.headers['user-agent'] });
    if (refuse) return res.writeHead(refuse.status, refuse.headers).end();
    const out = request(req.url, { method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    out.on('error', () => res.writeHead(502).end());
    req.pipe(out);
  });
  server.on('connect', (req, socket) => {
    seen.push({ connect: req.url });
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { seen, address: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

// A value quoted the way Git's own settings files need it. Unquoted, a Windows path like C:\Users\... has
// backslashes Git can't read, and every Git command on that computer stops.
const quoted = (v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
// What Git sends as its User-Agent, with a backslash and quotes in it, so the proxy shows whether the
// settings the check copies reach Git exactly as the computer has them.
const AGENT = 'office\\git "v2"';

/**
 * A Git settings file of the computer's own, with a proxy and a sign-in in it, and a Windows path for the
 * network's certificates whatever the system, which the check must copy so Git can still read it. The
 * certificates are only used for https, and the stand-in GitHub answers on http.
 */
function settings(proxyAddress) {
  const file = join(files, `gitconfig-${Math.random().toString(36).slice(2)}`);
  writeFileSync(file, [
    '[http]',
    `\tproxy = ${proxyAddress}`,
    '\textraHeader = Authorization: Basic bWFkZTp1cA==',
    `\tsslCAInfo = ${quoted('C:\\Users\\Host\\Office Certificates\\ca.pem')}`,
    `\tuserAgent = ${quoted(AGENT)}`,
    `[http "${github.env.GITHUB_GIT_URL}/"]`,
    `\tcookieFile = ${quoted(join(files, 'cookies.txt'))}`,
    '',
  ].join('\n'));
  return file;
}

test('the privacy check goes through the proxy in the computer\'s Git settings, and leaves out the sign-in kept there', async () => {
  // Listed only to a request that signs in, so a sign-in that got through would make it look public.
  github.answers.set(REPO, { git: 'signed-in', api: 404 });
  const through = await proxy();
  try {
    const r = await deploy({ ...github.env, GIT_CONFIG_GLOBAL: settings(through.address) });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /is public/);
    const asked = through.seen.filter((s) => s.url?.includes(`/${REPO}.git/info/refs`));
    assert.ok(asked.length, `Git didn't go through the proxy: ${JSON.stringify(through.seen)}`);
    assert.ok(asked.every((s) => !s.authorization), 'the sign-in in the settings file reached GitHub');
    assert.ok(asked.every((s) => s.agent === AGENT), `Git's settings didn't arrive as the computer has them: ${JSON.stringify(asked)}`);
  } finally {
    through.close();
    github.answers.delete(REPO);
  }
});

test('a proxy that asks for its own password doesn\'t make the repository count as private', async () => {
  const guarded = await proxy({ refuse: { status: 407, headers: { 'proxy-authenticate': 'Basic realm="office"' } } });
  try {
    // GitHub's API would say 404 here, as it does for a private repository and for a network that blocks GitHub.
    const r = await deploy({ ...github.env, GIT_CONFIG_GLOBAL: settings(guarded.address) });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /GitHub didn't say whether this repository is private/);
    assert.match(r.out, /REPO_PRIVATE_CONFIRMED/);
  } finally {
    guarded.close();
  }
});

test('GitHub\'s API is asked through HTTPS_PROXY when one is set', async (t) => {
  const tunnel = await proxy();
  try {
    // Only a Node that knows NODE_USE_ENV_PROXY can go through a proxy, and an older one asks directly.
    const probe = spawn(process.execPath, ['--no-warnings', '-e', 'fetch("https://probe.invalid/").catch(() => {})'], { env: { ...cleanEnv(), HTTPS_PROXY: tunnel.address, NODE_USE_ENV_PROXY: '1' }, stdio: 'ignore' });
    await new Promise((r) => probe.on('close', r));
    if (!tunnel.seen.some((s) => s.connect === 'probe.invalid:443')) return t.skip(`Node ${process.versions.node} can't send fetch through a proxy`);
    const r = await deploy({ HTTPS_PROXY: tunnel.address, GITHUB_API_URL: 'https://api.github.invalid', GITHUB_GIT_URL: 'https://github.invalid' });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /GitHub couldn’t be reached/);
    assert.ok(tunnel.seen.some((s) => s.connect === 'api.github.invalid:443'), JSON.stringify(tunnel.seen));
  } finally {
    tunnel.close();
  }
});
