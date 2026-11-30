// Demo mode prints its passwords on the door, and every page and photo in content/ shows behind them. These
// fail if a copy whose event.config.ts is still the sample, but whose pages or photos are the hosts' own,
// could run as a demo, at run time or past the build's check, which would show those pages to anyone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../event.config.ts';
import { ownContent, SAMPLE_EVENTS, SAMPLE_PHOTO } from '../scripts/sample-check.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';

// Each kit's sample, as its event.config.ts has it, so this runs in a host's copy too.
// The check reads only a photo's name, so the start of a PNG file stands in for one.
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const samples = SAMPLE_EVENTS.map((s) => ({ ...config, sample: true, hero: { ...config.hero, name: s.hero }, placeLine: s.placeLine, events: s.events.map(([slug, title, date, place]) => ({ slug, title, date, place })) }));

test('the demo refuses a copy whose pages or photos are the hosts\' own, though event.config.ts is the sample', async () => {
  const { demoRefusal } = await import('../src/demo/seed.ts');
  for (const sample of samples) {
    assert.equal(demoRefusal(sample, { pages: { 'content/pages/faq.md': true }, photos: [SAMPLE_PHOTO, '.DS_Store'] }), null, sample.hero.name);
    for (const content of [{ pages: { 'content/pages/faq.md': true, 'content/pages/our-story.md': false } }, { photos: [SAMPLE_PHOTO, 'beach.JPG'] }]) {
      const no = demoRefusal(sample, content);
      assert.equal(no?.name, 'SiteSetupError', JSON.stringify(content));
      assert.match(no.message, /content\/ holds your own pages or photos: content\/(pages\/our-story\.md|photos\/beach\.JPG)\./);
      assert.match(no.shown, /This demo holds a real event, so it stopped before showing anything\./);
    }
  }
  assert.deepEqual(ownContent({ pages: { 'content/pages/a.md': false }, photos: ['b.webp', SAMPLE_PHOTO, 'notes.txt'] }), ['content/pages/a.md', 'content/photos/b.webp']);
});

let home;
let dir;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'demo-own-content-'));
  dir = copySite(join(home, 'site'));
  // The sample's event.config.ts, one sample page and only the sample's photo, whatever this copy held.
  writeFileSync(join(dir, 'event.config.ts'), `export default ${JSON.stringify(samples[0])};\n`);
  // A host's copy may have no pages left at all.
  rmSync(join(dir, 'content/pages'), { recursive: true, force: true });
  mkdirSync(join(dir, 'content/pages'), { recursive: true });
  writeFileSync(join(dir, 'content/pages/faq.md'), '---\nsample: true\ntitle: Questions\n---\n\nAsk us anything.\n');
  rmSync(join(dir, 'content/photos'), { recursive: true, force: true });
  mkdirSync(join(dir, 'content/photos'));
  writeFileSync(join(dir, 'content/photos', SAMPLE_PHOTO), png);
  writeFileSync(join(home, 'wrangler.demo.jsonc'), JSON.stringify({ name: 'event-kit-demo', d1_databases: [{ binding: 'DB', database_name: 'event-kit-demo' }], vars: { DEMO_MODE: 'true' } }));
});
after(() => rmSync(home, { recursive: true, force: true }));

const check = () => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs'), '--test-without-sample-check', '--config', join(home, 'wrangler.demo.jsonc')], { cwd: dir, encoding: 'utf8', env: cleanEnv() });
const said = /DEMO_MODE is "true", but content\/ holds your own pages or photos/;

test('the build\'s check stops a demo with the hosts\' own page or photo in content/', () => {
  assert.doesNotMatch(check().stderr, said);
  writeFileSync(join(dir, 'content/pages/our-story.md'), '---\ntitle: Our story\n---\n\nHow we met.\n');
  const page = check();
  assert.equal(page.status, 1, page.stdout + page.stderr);
  assert.match(page.stderr, /content\/ holds your own pages or photos: content\/pages\/our-story\.md\. .*Set DEMO_MODE to "false" in wrangler\.demo\.jsonc for your own site\./);
  rmSync(join(dir, 'content/pages/our-story.md'));
  writeFileSync(join(dir, 'content/photos', 'beach.png'), png);
  const photo = check();
  assert.equal(photo.status, 1, photo.stdout + photo.stderr);
  assert.match(photo.stderr, /holds your own pages or photos: content\/photos\/beach\.png\./);
});
