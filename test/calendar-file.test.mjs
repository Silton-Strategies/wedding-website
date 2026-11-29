// Guards for the add-to-calendar file: an event at a private address doesn't carry a label like
// "At our home" into a guest's own calendar, where it would read as the guest's home. Each one fails if
// the problem comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema, setSetting } = await import('../src/lib/db.ts');
const { site } = await import('../src/lib/config.ts');
const { GET } = await import('../src/pages/calendar/[slug].ics.ts');

const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
async function ics(slug) {
  const res = await GET({ params: { slug }, locals: { session: admin }, url: new URL('https://x.test/') });
  assert.equal(res.status, 200);
  // Long lines are folded onto lines that start with a space. Unfolded, each field is one line again.
  return (await res.text()).replace(/\r\n /g, '');
}
const location = (file) => /^LOCATION:(.*)$/m.exec(file)?.[1];

test('a private-address event’s calendar file gives the street lines only, and no location before they’re typed', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  // The sample's own events change with each kit, so one event is made private for this test.
  const e = site.events[0];
  const before = { privateAddress: e.privateAddress, place: e.place, address: e.address, public: e.public };
  try {
    Object.assign(e, { privateAddress: true, place: 'At our home', address: [], public: false });
    assert.equal(location(await ics(e.slug)), undefined);
    await setSetting(`address:${e.slug}`, '12 Example Court\nQuillmere');
    const file = await ics(e.slug);
    assert.equal(location(file), '12 Example Court\\, Quillmere');
    assert.doesNotMatch(file, /At our home/);

    // An event with a public address still names its place first.
    Object.assign(e, { privateAddress: false, place: 'The Example Hall', address: ['1 Sample Road', 'Quillmere'] });
    assert.equal(location(await ics(e.slug)), 'The Example Hall\\, 1 Sample Road\\, Quillmere');
  } finally {
    for (const [k, v] of Object.entries(before)) if (v === undefined) delete e[k]; else e[k] = v;
  }
});
