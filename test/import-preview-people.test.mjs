// Guards for what the import preview says about the people who stay: someone switching between adult and child,
// which moves their yes between the caterer's counts, and someone who may bring more or fewer guests. Also the
// guest list download, whose household names follow the people when the site made them. Each runs the site's
// own code on the local stand-in for D1, and fails if one of these changes again goes through without a word.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, guestListSheet } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map(col)].join(',');
const person = (hid, pid, first, last, { age = 'adult', plus = 0 } = {}) => [hid, pid, first, last, age, plus, ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function apply(csv) {
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  await importGuests(csv, origin, { expectPlan: preview.plan });
  return preview;
}
async function reply(hid, answer) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', h.people[0].id);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, answer(p));
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
async function previewPage(csv) {
  const init = { method: 'POST', body: new URLSearchParams({ action: 'preview', csv }), headers: { 'content-type': 'application/x-www-form-urlencoded' } };
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, init), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return text(await res.text());
}

test('an age column pasted a row off names everyone who switches, with what they said yes to', async () => {
  await site();
  await apply(sheet(person('A', 'A-1', 'Al', 'Ash'), person('A', 'A-2', 'Bea', 'Ash', { age: 'child' })));
  await reply('A', (p) => (p.first === 'Al' ? 'yes' : 'no'));
  const shifted = sheet(person('A', 'A-1', 'Al', 'Ash', { age: 'child' }), person('A', 'A-2', 'Bea', 'Ash'));
  const preview = await importGuests(shifted, origin, { preview: true });
  assert.deepEqual(preview.ageChanges.map((c) => [c.id, c.to, c.yesTo.length]), [['A-1', 'child', slugs.length], ['A-2', 'adult', 0]]);
  const page = await previewPage(shifted);
  assert.match(page, /Now listed as a child: Al Ash \(Al and Bea Ash, said yes to /);
  assert.match(page, /Now listed as an adult: Bea Ash \(Al and Bea Ash\)/);
  // The same sheet again changes nobody's age, so the preview says nothing about ages.
  await importGuests(shifted, origin, { expectPlan: preview.plan });
  assert.deepEqual((await importGuests(shifted, origin, { preview: true })).ageChanges, []);
});

test('a change to how many guests someone may bring is in the preview, up as well as down', async () => {
  await site();
  await apply(sheet(person('P', 'P-1', 'Ann', 'Poe', { plus: 1 }), person('P', 'P-2', 'Bo', 'Poe', { plus: 2 })));
  const csv = sheet(person('P', 'P-1', 'Ann', 'Poe', { plus: 3 }), person('P', 'P-2', 'Bo', 'Poe', { plus: 0 }));
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.plusChanges.map((c) => [c.id, c.from, c.to]), [['P-1', 1, 3], ['P-2', 2, 0]]);
  const page = await previewPage(csv);
  assert.match(page, /Ann Poe \(Ann and Bo Poe\) may now bring 3 guests, up from 1\./);
  assert.match(page, /Bo Poe \(Ann and Bo Poe\) may now bring 0 guests, down from 2\./);
});

test('a household name the site made is left blank in the download, so it follows a renamed person', async () => {
  await site();
  await apply(sheet(person('H', 'H-1', 'Ann', 'Lee'), person('H', 'H-2', 'Bob', 'Lee')));
  const named = 'household_id,person_id,household_name,first,last,' + slugs.map(col).join(',');
  await apply([named, ['G', 'G-1', 'The Grand Lees', 'Cy', 'Lee', ...all].join(',')].join('\n'));
  const download = await guestListSheet();
  assert.match(download, /The Grand Lees/, 'a name the host gave is kept');
  assert.doesNotMatch(download, /Ann and Bob Lee/, 'a name the site made is left blank');
  // The host corrects a spelling in the downloaded sheet, and the greeting follows.
  await apply(download.replace(',Bob,', ',Rob,'));
  const h = await db().prepare("SELECT name FROM households WHERE id = 'H'").first();
  assert.equal(h.name, 'Ann and Rob Lee');
});
