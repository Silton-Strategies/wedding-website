// Guards for a family listed by size that replies while an Apply changes its places: the recount the preview
// promised can't run on a reply it never saw, so the family is asked to look its reply over again and the
// result page says so, instead of claiming answers were cleared. Runs the site's own code on the local
// stand-in for D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply, householdAnswered } = await import('../src/lib/rsvp.ts');
const { importGuests } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'family_size', 'children', ...slugs.map(col)].join(',');
const family = (size) => [head, ['F1', '', '', 'Okafor', 'adult', size, 0, ...slugs.map(() => 'Y')].join(',')].join('\n');

/** Saves the family's reply as `coming` of its places for every event. */
async function reply(coming) {
  const h = await loadHousehold('F1');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  for (const s of slugs) f.set(`n:${s}`, String(coming));
  const r = await saveHouseholdReply(h.household, h.people, h.invitations, f);
  assert.deepEqual(r.missing, []);
}

test('a family that replies while an Apply shrinks it is asked again, and the result says so', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(family(4), origin);
  await reply(3);
  const preview = await importGuests(family(2), origin, { preview: true });
  assert.equal(preview.recounted.length, 1);
  assert.ok(preview.recounted[0].cleared.length > 0 && preview.recounted[0].asked, 'the preview says 3 no longer fit and the family is asked');

  // The family sends "3" again from a page opened before the Apply, just as its part is saved.
  const DB = globalThis.testEnv.DB;
  const batch = DB.batch.bind(DB);
  let done = false;
  DB.batch = async (stmts) => {
    if (!done && stmts.some((s) => /INSERT INTO households/.test(s.sql))) {
      done = true;
      await reply(3);
    }
    return batch(stmts);
  };
  const applied = await importGuests(family(2), origin, { expectPlan: preview.plan });
  DB.batch = batch;

  const h = await loadHousehold('F1');
  assert.equal(h.household.needs_reconfirm, 1, 'the family is asked to look over its reply for its new places');
  const events = slugs.map((slug) => ({ slug }));
  assert.equal(householdAnswered({ ...h, events }), false);
  assert.deepEqual(applied.recounted.map((r) => [r.id, r.late, r.cleared.length]), [['F1', true, 0]], 'the result doesn’t claim answers were cleared');
});

test('a family that doesn’t reply during the Apply is recounted as the preview said', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(family(4), origin);
  await reply(3);
  const preview = await importGuests(family(2), origin, { preview: true });
  const applied = await importGuests(family(2), origin, { expectPlan: preview.plan });
  assert.deepEqual(applied.recounted, preview.recounted);
  const h = await loadHousehold('F1');
  assert.equal(h.household.needs_reconfirm, null);
  assert.equal(h.replies.filter((r) => r.attending === 1).length, 0, 'the 3 that no longer fit were cleared');
});
