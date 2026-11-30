// Guards for demo mode in a copy whose events differ from the sample's. The demo's made-up guests are invited
// by the sample's event names, so their import can stop. The terminal then says why, and the demo tries again
// next time, instead of showing links that all fail with no word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import { pathToFileURL } from 'node:url';
import { asSampleConfig, kitVariants, kitWorkspace, sampleConfig, variantsDir } from './support/sample-shape.mjs';
import { holdsSample, SAMPLE_EVENTS, SAMPLE_WORDS } from '../scripts/sample-check.mjs';

const { ensureSchema, getSetting, db } = await import('../src/lib/db.ts');
const { seedDemo } = await import('../src/demo/seed.ts');
const { readSheet } = await import('../src/lib/sheet.ts');

test('a demo whose made-up guests can’t be added says so and isn’t marked as filled in', async (t) => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  // Someone else already holds the first made-up guest's person_id, which stops the import here whatever the
  // events are. In a copy with other events, the missing event columns stop it too.
  const first = readSheet(readFileSync(new URL('../src/demo/guests.csv', import.meta.url), 'utf8')).rows.find((r) => r.cells.person_id).cells;
  await db().batch([
    db().prepare("INSERT INTO households (id, name) VALUES ('ZZ9', 'Someone Else')"),
    db().prepare("INSERT INTO people (id, household_id, first, last) VALUES (?, 'ZZ9', 'Someone', 'Else')").bind(first.person_id),
  ]);
  const said = t.mock.method(console, 'error', () => {});
  await seedDemo();
  // Node prints its own warnings through console.error too, like a deprecation on a newer Node, and those
  // say nothing about the demo.
  const told = said.mock.calls.map((c) => c.arguments[0]).filter((m) => !String(m).startsWith('(node:'));
  assert.equal(told.length, 1, told.join('\n'));
  assert.match(told[0], /^Demo mode couldn’t add its made-up guests, because they’re written for the sample’s events/);
  assert.equal(await getSetting('demo_seeded'), null);
  assert.equal((await db().prepare('SELECT COUNT(*) AS n FROM open_replies').first()).n, 0);
});

// Demo mode prints its passwords on the door. On a copy that holds the hosts' own event, anyone who found the
// demo's address could read the real names, dates, places, pages and photos, so it shows nothing there.
test('demo mode runs only on the kit’s own sample, never on a copy that holds a real event', async () => {
  const { demoRefusal } = await import('../src/demo/seed.ts');
  const { default: config } = await import('../event.config.ts');
  assert.equal(demoRefusal() === null, sampleConfig, 'the site asks about its own event.config.ts');
  // Each kit's sample, as its event.config.ts has it, so this runs in a host's copy too.
  for (const s of SAMPLE_EVENTS) {
    const sample = asSampleConfig(s, config);
    assert.equal(demoRefusal(sample), null, `the ${s.hero} sample itself runs as a demo`);
    const own = (change) => {
      const c = structuredClone(sample);
      change(c);
      return c;
    };
    // A host who kept the sample's line and its town but put in some of their own event.
    const real = [
      own((c) => delete c.sample),
      own((c) => (c.hero.name = 'Riley Lakeside')),
      own((c) => (c.events[0].title = 'Welcome Supper')),
      own((c) => (c.events[0].date = '2027-06-12')),
      own((c) => (c.events.at(-1).place = 'Lakeside Park')),
      own((c) => c.events.push({ slug: 'lakeside-coffee', title: 'Lakeside Coffee', date: '2027-06-13', place: 'Lakeside Cafe' })),
      own((c) => c.events.pop()),
      // The hosts' own names, contact, site name, venue address, times or notes beside the sample's events.
      own((c) => (c.hosts = 'Riley and Sam')),
      own((c) => (c.contact = 'Riley')),
      own((c) => (c.siteName = 'Riley’s Party')),
      own((c) => (c.siteNameLines = ['Riley’s', 'Party'])),
      own((c) => (c.events.at(-1).address = ['12 Lakeside Lane', 'Elm Town'])),
      own((c) => (c.events[0].address = ['12 Lakeside Lane', 'Elm Town'])),
      own((c) => (c.events[0].time = '19:15')),
      own((c) => (c.events[0].endTime = '22:15')),
      own((c) => (c.events[0].note = 'Park on the street, the driveway is for the caterers.')),
      JSON.parse(JSON.stringify(sample).replace(new RegExp(SAMPLE_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi'), 'Elm Town')),
    ];
    for (const c of real) {
      const no = demoRefusal(c);
      assert.equal(no?.name, 'SiteSetupError', JSON.stringify(c.events));
      assert.match(no.shown, /This demo holds a real event, so it stopped before showing anything\./);
    }
  }
  // The site asks before it touches the database.
  assert.match(readFileSync(new URL('../src/lib/db.ts', import.meta.url), 'utf8'), /m\.demoRefusal\(\); if \(no\) throw no; \}\) : Promise\.resolve\(\);\n    p = demo\.then\(alreadySetUp\)/);
});

test('every kit\'s own sample counts as the untouched sample, so its demo and previews still run', { skip: !kitWorkspace && 'only the kit\'s own workspace holds both samples' }, async () => {
  for (const kit of kitVariants) {
    const { default: c } = await import(pathToFileURL(`${variantsDir}${kit}/event.config.ts`).href);
    assert.equal(holdsSample(c), true, `${kit}: update SAMPLE_EVENTS in scripts/sample-check.mjs to match its event.config.ts`);
  }
});
