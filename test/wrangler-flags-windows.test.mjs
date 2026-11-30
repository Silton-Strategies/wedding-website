// Windows shows a script another program's command line only through PowerShell. These fail if a deploy
// started on Windows with --domain, --route or --routes could go on unchecked, as it would take a web address
// and its DNS record over without asking, or with --name, --var, --env or --keep-vars, which get around the
// checks on wrangler.jsonc, or if a command line that couldn't be read passed as a clean one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refusedFlags, splitCommandLine } from '../scripts/wrangler-flags.mjs';

// The processes above the check on Windows, as PowerShell lists them: a shell, Wrangler run by Node, and npx.
const table = (wranglerLine) => new Map([
  [40, { argv: splitCommandLine('C:\\Windows\\system32\\cmd.exe /d /s /c "node scripts/check-config.mjs --from-wrangler"'), ppid: 30 }],
  [30, { argv: splitCommandLine(wranglerLine), ppid: 20 }],
  [20, { argv: splitCommandLine('"C:\\Program Files\\nodejs\\node.exe" "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js" wrangler deploy'), ppid: 10 }],
  [10, { argv: splitCommandLine('C:\\Windows\\explorer.exe'), ppid: 4 }],
]);

test('a Windows command line that starts Wrangler with a web address of its own is found', () => {
  const wrangler = '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\Sam Lee\\site\\node_modules\\wrangler\\bin\\wrangler.js" deploy';
  for (const [flags, found] of [[' --domain event.example.com', ['--domain']], [' "--routes=event.example.com/*"', ['--routes']], [' --route event.example.com/* --domains x.example.com', ['--route', '--domains']]]) {
    const all = table(wrangler + flags);
    assert.deepEqual(refusedFlags((pid) => all.get(pid), 40).sort(), found.sort(), flags);
  }
  const plain = table(`${wrangler} --dry-run --env-file .env.example`);
  assert.deepEqual(refusedFlags((pid) => plain.get(pid), 40), []);
});

test('a Windows command line that names another Worker, a variable or other settings for Wrangler is found', () => {
  const wrangler = '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\Sam Lee\\site\\node_modules\\wrangler\\bin\\wrangler.js" deploy';
  for (const [flags, found] of [[' --name other-site', ['--name']], [' --var GUEST_PASSWORD:made-up', ['--var']], [' --env=production', ['--env']], [' -e production', ['--env']], [' --keep-vars', ['--keep-vars']], [' --name=x --domain y.example.com', ['--name', '--domain']]]) {
    const all = table(wrangler + flags);
    assert.deepEqual(refusedFlags((pid) => all.get(pid), 40).sort(), found.sort(), flags);
  }
});

test('quoted parts of a Windows command line stay whole', () => {
  assert.deepEqual(splitCommandLine('"C:\\Program Files\\nodejs\\node.exe" wrangler.cmd  deploy --domain=x'), ['C:\\Program Files\\nodejs\\node.exe', 'wrangler.cmd', 'deploy', '--domain=x']);
});

test('a command line that can\'t be read at all is reported as unread, not as clean', () => {
  assert.equal(refusedFlags(() => undefined, 40), undefined);
});
