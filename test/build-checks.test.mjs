// Smaller guards around building and running the site. Each fails if its problem comes back: a home
// page button to a missing page, a misspelled page setting, a sample password accepted on a real site,
// a new database left without the current schema version, or site code that the local test server refuses to load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { ADMIN, NEW_GUEST } from './support/passwords.mjs';
import { KIT_ONLY } from './support/sample-shape.mjs';

const { validateConfig, readPageKeys } = await import('../src/lib/validate.ts');
const { guestPassword, adminPassword, EXAMPLE_PASSWORDS } = await import('../src/lib/env.ts');
const { ensureSchema } = await import('../src/lib/db.ts');

const themes = [config.theme];
const page = (slug, head = 'title: A page') => ({ slug, keys: readPageKeys(head) });

test('guide.page must name a page that exists', () => {
  const guided = { ...config, guide: { ...config.guide, page: 'what-to-expect' } };
  assert.ok(!validateConfig(guided, themes, [page('what-to-expect')]).some((p) => /guide\.page/.test(p)));
  const problems = validateConfig(guided, themes, [page('travel')]);
  assert.ok(problems.some((p) => /guide\.page is "what-to-expect", but there is no content\/pages\/what-to-expect\.md/.test(p)), problems.join('\n'));
});

test('an unknown page setting stops the build, with the setting it was probably meant to be', () => {
  const problems = validateConfig({ ...config, guide: undefined }, themes, [page('evening', 'title: Evening\nFor: party'), page('travel', 'title: Travel\nfro: party\nmenu: Travel'), page('faq', 'title: FAQ\ncolour: blue')]);
  assert.ok(problems.some((p) => /evening\.md: "For:" isn't a page setting\. Did you mean "for:"\?/.test(p)), problems.join('\n'));
  assert.ok(problems.some((p) => /travel\.md: "fro:" isn't a page setting\. Did you mean "for:"\?/.test(p)));
  assert.ok(problems.some((p) => /faq\.md: "colour:" isn't a page setting\. The settings are/.test(p)));
  // Every real setting, a for: list, a comment and a value with a colon in it all pass.
  const fine = page('ok', 'title: "Travel: getting here"\nlabel: x\nmenu: y\norder: 2\nlivestream: true\nfor:\n  - party\n# note: hi');
  assert.deepEqual(validateConfig({ ...config, guide: undefined }, themes, [fine]).filter((p) => /isn't a page setting/.test(p)), []);
});

// A family may delete .dev.vars.example, so the file is read only in the kit, and only whether it holds each
// sample is printed, never what it holds. A copy whose example holds its own values is stopped by the build
// (test/dev-vars-example.test.mjs).
test('.dev.vars.example shows the sample passwords the site treats as not set', { skip: KIT_ONLY }, () => {
  const example = readFileSync(new URL('../.dev.vars.example', import.meta.url), 'utf8');
  assert.ok(example.includes(`GUEST_PASSWORD="${EXAMPLE_PASSWORDS.guest}"`), '.dev.vars.example shows EXAMPLE_PASSWORDS.guest as its GUEST_PASSWORD');
  assert.ok(example.includes(`ADMIN_PASSWORD="${EXAMPLE_PASSWORDS.admin}"`), '.dev.vars.example shows EXAMPLE_PASSWORDS.admin as its ADMIN_PASSWORD');
});

test('the sample passwords never open a real site, in any spacing or case', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: 'Pick-A-Guest-Password ', ADMIN_PASSWORD: EXAMPLE_PASSWORDS.admin };
  assert.equal(guestPassword(), undefined);
  assert.equal(adminPassword(), undefined);
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: NEW_GUEST, ADMIN_PASSWORD: ADMIN };
  assert.equal(guestPassword(), NEW_GUEST);
});

test('a new database is stamped with the current schema version, and an older one is left to upgrade', async () => {
  const version = (DB) => DB.sqlite.prepare("SELECT value FROM settings WHERE key = 'schema_version'").get()?.value;
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const fresh = globalThis.testEnv.DB;
  assert.match(version(fresh) ?? '', /^\d+$/);
  // A database made by a copy of the kit from before the stamp has tables but no version.
  const older = fakeD1();
  older.sqlite.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  globalThis.testEnv = { DB: older, DEMO_MODE: 'false' };
  await ensureSchema();
  // It has no households table yet, so that table is made with every column and stamped like a new
  // database. The column check in src/lib/db.ts finds nothing missing, so no ALTER TABLE runs.
  assert.equal(version(older), version(fresh) === '0' ? undefined : version(fresh));
});

test('the site\'s code never loads Wrangler\'s config file, which the local test server refuses', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url));
  const files = [];
  const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f))));
  walk(src);
  for (const f of files.filter((x) => /\.(ts|astro|mjs|js)$/.test(x))) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /from\s+['"][^'"]*wrangler\.jsonc?/, f);
  }
});

test('GitHub\'s check pins its actions, exempts no fork, and checks the demo links only in the kit\'s own repositories', { skip: KIT_ONLY }, () => {
  const yml = readFileSync(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8');
  for (const use of yml.match(/uses: \S+/g)) assert.match(use, /@[0-9a-f]{40}$/, use);
  assert.doesNotMatch(yml, /repository\.fork/);
  assert.match(yml, /check:dev/);
  const demoStep = yml.slice(yml.indexOf('DEMO_LINK') - 400, yml.indexOf('DEMO_LINK'));
  assert.match(demoStep, /github\.repository == 'Silton-Strategies\/brit-mitzvah-website' \|\|\s+github\.repository == 'Silton-Strategies\/wedding-website'/);
});
