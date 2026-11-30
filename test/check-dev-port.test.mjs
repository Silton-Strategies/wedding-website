// `PORT=4400 npm run check:dev` signs in to whatever answers on that port. These fail if a port another
// program already holds, like the hosts' own npm run dev, could get the check's made-up password and a
// misleading failure, instead of a plain message before anything starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-dev.mjs', import.meta.url));

test('check:dev with a PORT that is already taken stops before it starts a server', async () => {
  const other = createServer();
  await new Promise((done) => other.listen(0, 'localhost', done));
  try {
    const { port } = other.address();
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, PORT: String(port) }, timeout: 60_000 });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, new RegExp(`Port ${port} is already in use`));
    assert.doesNotMatch(r.stdout, /signed in a guest/);
  } finally {
    other.close();
  }
  // A server that moved to another port once started is no server of the check's.
  assert.match(readFileSync(script, 'utf8'), /the test server started on port \$\{moved\} instead/);
});
