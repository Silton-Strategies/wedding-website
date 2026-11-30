// .dev.vars.example goes to GitHub with the code, and only its copy, .dev.vars, stays on the hosts' computer. These
// fail if a password typed into the example instead of the copy could pass the checks and be committed, or if the
// check said the password back, or stopped a copy that holds only the kit's own sample values.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { EXAMPLE_PASSWORDS } from '../src/lib/env.ts';

let home;
let copy;
let config;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'dev-vars-example-'));
  copy = copySite(join(home, 'site'));
  config = join(home, 'wrangler.jsonc');
  writeFileSync(config, JSON.stringify({ name: 'spring-celebration', d1_databases: [{ binding: 'DB', database_name: 'spring-celebration' }], vars: { DEMO_MODE: 'false' } }));
});
after(() => rmSync(home, { recursive: true, force: true }));

function check() {
  const child = spawn(process.execPath, [join(copy, 'scripts/check-config.mjs'), '--config', config, '--test-without-sample-check'], { cwd: copy, env: cleanEnv() });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

const example = (guest, admin, more = '') => writeFileSync(join(copy, '.dev.vars.example'), `# Copy this file to .dev.vars, then edit the copy.\nGUEST_PASSWORD="${guest}"\nADMIN_PASSWORD="${admin}"\n# LIVESTREAM_LINK="https://example.com/your-stream"\n${more}DEMO_MODE="false"\n`);

test('the kit\'s own sample values in .dev.vars.example pass', async () => {
  example(EXAMPLE_PASSWORDS.guest, EXAMPLE_PASSWORDS.admin);
  const r = await check();
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /\.dev\.vars\.example holds/);
  // Emptied values aren't anyone's password either.
  example('', '');
  assert.equal((await check()).code, 0);
});

test('a password of the hosts\' own typed into .dev.vars.example stops the check, which never says it back', async () => {
  const guest = ['lantern', 'harbor', 'violet'].join(' ');
  const admin = ['copper', 'meadow', 'whistle', 'ninety'].join('-');
  example(guest, admin);
  const r = await check();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /\.dev\.vars\.example holds values of your own for GUEST_PASSWORD and ADMIN_PASSWORD\. That file is in your code on GitHub/);
  assert.match(r.out, /Copy \.dev\.vars\.example to a file named \.dev\.vars, which is never uploaded/);
  assert.ok(r.out.includes(`GUEST_PASSWORD="${EXAMPLE_PASSWORDS.guest}"`), r.out);
  assert.match(r.out, /Pick new passwords as well/);
  assert.ok(!r.out.includes(guest) && !r.out.includes(admin), 'the check printed the password it found');
  // A livestream link turned on there counts too, and the commented-out sample line doesn't.
  example(EXAMPLE_PASSWORDS.guest, EXAMPLE_PASSWORDS.admin, 'LIVESTREAM_LINK="https://stream.example.net/our-room"\n');
  const link = await check();
  assert.equal(link.code, 1, link.out);
  assert.match(link.out, /\.dev\.vars\.example holds a value of your own for LIVESTREAM_LINK/);
  assert.doesNotMatch(link.out, /our-room/);
});
