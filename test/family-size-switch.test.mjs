// Guards for a family whose answers sit on its people's ids while the import changes who among them is a child:
// named people turned into a family listed by size, a family listed by size turned into named people with the
// numbered person_ids, and a family listed by size brought back with a new size. Each runs the site's own code
// on the local stand-in for D1, and fails if a yes is moved between the adult and child counts without a word.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply, householdAnswered } = await import('../src/lib/rsvp.ts');
const { importGuests, summary } = await import('../src/lib/admin.ts');

const events = config.events;
const slugs = events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', 'email', 'phone', 'status', ...slugs.map(col)].join(',');
const person = (hid, pid, first, last, age = 'adult') => [hid, pid, '', first, last, age, 0, '', '', '', '', '', ...all].join(',');
const family = (hid, last, size, kids = '') => [hid, '', '', '', last, 'adult', 0, size, kids, '', '', '', ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';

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
async function replyNamed(hid, answer) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', h.people[0].id);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, answer(p));
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
async function replyCounts(hid, adults, children) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  for (const s of slugs) {
    f.set(`n:${s}:adults`, String(adults));
    f.set(`n:${s}:children`, String(children));
  }
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
const yesCounts = async () => {
  const c = (await summary()).counts.find((x) => x.slug === slugs[0]);
  return { adults: c.yesAdults, kids: c.yesKids, places: c.yesPlaces, waiting: c.waiting };
};
const answered = async (hid) => householdAnswered({ ...(await loadHousehold(hid)), events });

test('named people turned into a family listed by size keep who is a child among those coming', async () => {
  await site();
  // Dad and the child are coming, Mom isn't. The family row puts its child in the last place.
  await apply(sheet(person('F', 'F-1', 'Dad', 'Ono'), person('F', 'F-2', 'Kid', 'Ono', 'child'), person('F', 'F-3', 'Mom', 'Ono')));
  await replyNamed('F', (p) => (p.first === 'Mom' ? 'no' : 'yes'));
  assert.deepEqual(await yesCounts(), { adults: 1, kids: 1, places: 0, waiting: 0 });
  const preview = await apply(sheet(family('F', 'Ono', 3, 1)));
  assert.equal(preview.recounted.length, 1, 'the preview says the answers are recounted');
  assert.ok(preview.recounted[0].kept.includes(`${events.find((e) => e.slug === slugs[0]).title}, 1 adult and 1 child coming`), preview.recounted[0].kept.join(' | '));
  assert.deepEqual(await yesCounts(), { adults: 1, kids: 1, places: 0, waiting: 0 });
  assert.equal(await answered('F'), true);
});

test('a family listed by size turned into named people with its numbered ids keeps its numbers', async () => {
  await site();
  // Places F-1 and F-2 are adults, F-3 and F-4 children. Only the two children are coming.
  await apply(sheet(family('K', 'Park', 4, 2)));
  await replyCounts('K', 0, 2);
  // The host names them children first, reusing K-1 to K-4.
  const preview = await apply(sheet(person('K', 'K-1', 'Ivy', 'Park', 'child'), person('K', 'K-2', 'Jo', 'Park', 'child'), person('K', 'K-3', 'Ma', 'Park'), person('K', 'K-4', 'Pa', 'Park')));
  assert.equal(preview.recounted.length, 1);
  assert.deepEqual(await yesCounts(), { adults: 0, kids: 2, places: 0, waiting: 0 }, 'two children were coming, no adults');
  assert.equal(await answered('K'), true);
});

test('named people never get a number’s answer that can’t say which of them it means', async () => {
  await site();
  await apply(sheet(family('K', 'Park', 4, 2)));
  // One adult and one child are coming. Which adult, and which child, the numbers don't say.
  await replyCounts('K', 1, 1);
  const preview = await apply(sheet(person('K', 'K-1', 'Ma', 'Park'), person('K', 'K-2', 'Pa', 'Park'), person('K', 'K-3', 'Ivy', 'Park', 'child'), person('K', 'K-4', 'Jo', 'Park', 'child')));
  assert.ok(preview.recounted[0].cleared.length > 0 && preview.recounted[0].asked);
  const replies = (await db().prepare("SELECT COUNT(*) AS n FROM replies WHERE person_id LIKE 'K-%'").first()).n;
  assert.equal(replies, 0, 'nobody is answered for by guesswork');
  assert.equal(await answered('K'), false, 'the household is asked to reply again');
});

test('a family listed by size that comes back with fewer children is asked again, not counted as more adults', async () => {
  await site();
  await apply(sheet(family('Q', 'Diaz', 4, 2)));
  await replyCounts('Q', 2, 2);
  // Remove on the guest list, then the host brings the family back with one child.
  await db().prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = 'Q'").run();
  const preview = await apply(sheet(family('Q', 'Diaz', 4, 1)));
  assert.deepEqual(preview.comingBack.map((h) => h.id), ['Q']);
  assert.equal(preview.recounted.length, 1);
  assert.equal(preview.recounted[0].asked, true);
  const c = await yesCounts();
  assert.notEqual(c.adults, 3, 'a child who said yes isn’t counted as an adult');
  assert.equal(await answered('Q'), false);
});

test('a family listed by size that comes back as it was keeps its reply and isn’t recounted', async () => {
  await site();
  await apply(sheet(family('Q', 'Diaz', 4, 2)));
  await replyCounts('Q', 2, 1);
  // Marked uninvited in the sheet, which marks its places uninvited too, then brought back the same.
  await apply(sheet([...family('Q', 'Diaz', 4, 2).split(',').slice(0, 11), 'uninvited', ...all].join(',')));
  const preview = await apply(sheet(family('Q', 'Diaz', 4, 2)));
  assert.deepEqual(preview.recounted, []);
  assert.deepEqual(await yesCounts(), { adults: 2, kids: 1, places: 0, waiting: 0 });
  assert.equal(await answered('Q'), true);
});
