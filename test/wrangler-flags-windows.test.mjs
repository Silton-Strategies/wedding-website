// Windows shows a script another program's command line only through PowerShell. These fail if a deploy
// started on Windows with --domain, --route or --routes could go on unchecked, as it would take a web address
// and its DNS record over without asking, or if a command line that couldn't be read passed as a clean one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressFlags, splitCommandLine } from '../scripts/wrangler-flags.mjs';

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
    assert.deepEqual(addressFlags((pid) => all.get(pid), 40).sort(), found.sort(), flags);
  }
  const plain = table(`${wrangler} --dry-run`);
  assert.deepEqual(addressFlags((pid) => plain.get(pid), 40), []);
});

test('quoted parts of a Windows command line stay whole', () => {
  assert.deepEqual(splitCommandLine('"C:\\Program Files\\nodejs\\node.exe" wrangler.cmd  deploy --domain=x'), ['C:\\Program Files\\nodejs\\node.exe', 'wrangler.cmd', 'deploy', '--domain=x']);
});

test('a command line that can\'t be read at all is reported as unread, not as clean', () => {
  assert.equal(addressFlags(() => undefined, 40), undefined);
});
