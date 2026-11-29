// A page the site can't show stops every signed-in page, because each one's menu lists the pages. These
// run the build's first check on a host's copy holding such a page, and fail if it would pass again and the
// mistake would only show up as an error page for every guest. Also here: the other mistakes in a page or in
// event.config.ts that the same check stops, like a photo line pointing at nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const { validateConfig, readPageTitle, pageSettings, RESERVED_PAGES } = await import('../src/lib/validate.ts');
const config = (await import('../event.config.ts')).default;

let dir;
before(() => {
  dir = copySite(mkdtempSync(join(tmpdir(), 'page-names-')));
  // A host's copy may have no pages or photos, and GitHub drops an empty folder.
  for (const f of ['content/pages', 'content/photos']) mkdirSync(join(dir, f), { recursive: true });
});
after(() => rmSync(dir, { recursive: true, force: true }));

function checkConfig() {
  const child = spawn(process.execPath, ['scripts/check-config.mjs'], { cwd: dir, env: cleanEnv() });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

/** Runs the check with one more page in the copy, then takes it out again. */
async function withPage(name, text) {
  const file = join(dir, 'content/pages', name);
  writeFileSync(file, text);
  try {
    return await checkConfig();
  } finally {
    rmSync(file);
  }
}

const page = (head = 'title: Getting here\nmenu: Travel') => `---\n${head}\n---\n\nTake the train.\n`;

test('the copy passes as it is, so each stop below comes from the page it adds', async () => {
  const r = await checkConfig();
  assert.equal(r.code, 0, r.out);
});

test('a page file with capitals or spaces in its name stops the build with a name that would work', async () => {
  // Names no site of the kit holds in any letter case, since on Windows and on a Mac "Travel.md" would
  // overwrite a page named travel.md and keep its name.
  for (const [name, better] of [['Name-Check.md', 'name-check.md'], ['name check two.md', 'name-check-two.md']]) {
    assert.ok(!readdirSync(join(dir, 'content/pages')).some((f) => f.toLowerCase() === name.toLowerCase()), name);
    const r = await withPage(name, page());
    assert.equal(r.code, 1, name);
    assert.ok(r.out.includes(`content/pages/${name}: a page's file name may only use lowercase letters, numbers and hyphens`), r.out);
    assert.ok(r.out.includes(`like ${better}`), r.out);
  }
});

test('a page file name longer than 31 characters stops the build and says how long it may be', async () => {
  const name = `${'getting-here-and-places-to-stay'}xx`;
  assert.equal(name.length, 33);
  const r = await withPage(`${name}.md`, page());
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /the file name is 33 characters before \.md, and a page's file name can be up to 31/);
});

test('a page file named for one of the site\'s own pages stops the build', async () => {
  const r = await withPage('photos.md', page());
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /content\/pages\/photos\.md: "photos" is already a page of the site/);
  assert.match(r.out, /like our-photos\.md/);
  for (const slug of RESERVED_PAGES) assert.ok(validateConfig(config, [config.theme], [{ slug, title: 'A page' }]).some((p) => p.includes(`"${slug}" is already a page`)), slug);
});

test('a page with no title, or an empty one, stops the build', async () => {
  for (const head of ['menu: Travel', 'title:\nmenu: Travel', 'title: ""']) {
    const r = await withPage('getting-here.md', page(head));
    assert.equal(r.code, 1, head);
    assert.match(r.out, /content\/pages\/getting-here\.md needs a title: line at the top/);
  }
  // A title written the other ways YAML allows still counts.
  assert.equal(readPageTitle("title: 'Getting here'"), 'Getting here');
  assert.equal(readPageTitle('title: >\n  Getting here\nmenu: Travel'), 'Getting here');
  assert.equal(readPageTitle('title: Party #1'), 'Party');
});

test('a page saved with a byte order mark still has its settings checked', async () => {
  assert.equal(pageSettings('﻿---\ntitle: A\n---\n'), 'title: A');
  assert.equal(pageSettings('\n---\r\ntitle: A\r\n---\r\n'), 'title: A');
  const r = await withPage('getting-here.md', `﻿${page('title: Getting here\nfro: party')}`);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /"fro:" isn't a page setting\. Did you mean "for:"\?/);
});

test('a photo line pointing at a missing photo, or at a kind the site can\'t show, stops the build', async () => {
  const missing = await withPage('getting-here.md', `${page()}\n![The station](/photos/station.jpg)\n`);
  assert.equal(missing.code, 1, missing.out);
  assert.match(missing.out, /points to \/photos\/station\.jpg, but content\/photos has no photo with that name/);
  writeFileSync(join(dir, 'content/photos/station.heic'), 'not a real photo');
  try {
    const heic = await withPage('getting-here.md', `${page()}\n![The station](/photos/station.heic)\n`);
    assert.equal(heic.code, 1, heic.out);
    assert.match(heic.out, /\/photos\/station\.heic can't be shown/);
    assert.match(heic.out, /like station\.jpg/);
  } finally {
    rmSync(join(dir, 'content/photos/station.heic'));
  }
  // The site finds a photo whose name differs only in case, so the check does too, and a note to the hosts is never shown.
  // Only the name is read by this check.
  writeFileSync(join(dir, 'content/photos/Station.PNG'), 'a photo');
  try {
    const fine = await withPage('getting-here.md', `${page()}\n![The station](/photos/station.png)\n<!-- ![old](/photos/gone.jpg) -->\n`);
    assert.equal(fine.code, 0, fine.out);
  } finally {
    rmSync(join(dir, 'content/photos/Station.PNG'));
  }
});

test('an event slug that is too long is told so, apart from one with the wrong characters', () => {
  const events = (slug) => validateConfig({ ...config, events: [{ ...config.events[0], slug }] }, [config.theme]);
  assert.ok(events('x'.repeat(35)).some((p) => p.includes('is 35 characters, and a slug can be up to 31')));
  assert.ok(events('Party Time').some((p) => p.includes('may only use lowercase letters, numbers and hyphens, start with a letter or number, and be up to 31 characters')));
  assert.ok(!events('x'.repeat(31)).some((p) => /slug/.test(p)));
});

test('an event that ends at the time it starts is refused, since calendars would hold it for a day', () => {
  const at = (time, endTime) => validateConfig({ ...config, events: [{ ...config.events[0], time, endTime }] }, [config.theme]);
  assert.ok(at('18:30', '18:30').some((p) => p.includes('is the same as its time, 18:30')));
  assert.ok(at('9:00', '09:00').some((p) => p.includes('is the same as its time')));
  assert.ok(!at('18:30', '22:00').some((p) => /endTime/.test(p)));
  assert.ok(!at('22:00', '01:00').some((p) => /endTime/.test(p)));
});
