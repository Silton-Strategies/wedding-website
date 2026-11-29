// Guards for changes to the guest list made while an Apply is saving, from another tab or by a co-host. An
// Apply reads the list, then saves for a few seconds. A Remove or a second Apply in that time must stop it
// with a message, never be undone or half merged without a word. Also guards that every way of making a
// new link starts the household's reply saves fresh, as New link does.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdClock } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, removeHousehold, newLinksForUnopened } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');

// The reply-save cap counts by UTC day, so the clock holds still through this file.
holdClock();
const slugs = config.events.map((e) => e.slug);
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'family_size', 'children', 'email', 'phone', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const person = (hid, pid, first, email = '') => [hid, pid, first, 'Tester', 'adult', '', '', email, '', ...slugs.map(() => 'Y')].join(',');
const sheet = (...rows) => [head, ...rows].join('\n');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const one = (sql, ...args) => db().prepare(sql).bind(...args).first();
const all = async (sql, ...args) => (await db().prepare(sql).bind(...args).all()).results;
/** Runs `step` once, just before the first batch whose statements match `sql`, the moment an Apply starts saving. */
function before(sql, step) {
  const DB = globalThis.testEnv.DB;
  const batch = DB.batch.bind(DB);
  let done = false;
  DB.batch = async (stmts) => {
    if (!done && stmts.some((s) => sql.test(s.sql))) {
      done = true;
      await step();
    }
    return batch(stmts);
  };
}

test('a Remove pressed while an Apply is saving stays removed, and the Apply says the list changed', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann', 'ann@example.com'), person('H2', 'H2-1', 'Bo', 'bo@example.com')), origin);
  const next = sheet(person('H1', 'H1-1', 'Ann', 'ann@example.com'), person('H2', 'H2-1', 'Bo', 'bo2@example.com'));
  const preview = await importGuests(next, origin, { preview: true });
  before(/INSERT INTO households/, () => removeHousehold('H1'));
  const r = await importGuests(next, origin, { expectPlan: preview.plan, token: 't1' });
  assert.equal(r.refused, undefined);
  assert.match(r.problems[0], /guest list changed while this import was saving/);
  const h1 = await one("SELECT status, code_hash FROM households WHERE id = 'H1'");
  assert.equal(h1.status, 'uninvited', 'the household the host removed stays removed');
  assert.equal(h1.code_hash, null);
  assert.equal((await one("SELECT email FROM households WHERE id = 'H2'")).email, 'bo@example.com', 'nothing of the stopped Apply was saved');
});

test('two Applies saving at once: the one that read the older list stops, and the other one’s guest keeps every invitation', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H2', 'H2-1', 'Bo')), origin);
  const sheetA = sheet(person('H1', 'H1-1', 'Ann', 'ann@example.com'));
  const sheetB = sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-3', 'Cy'));
  const previewA = await importGuests(sheetA, origin, { preview: true });
  const previewB = await importGuests(sheetB, origin, { preview: true });
  let resultB;
  // A has read the guest list. B's whole Apply is saved before A's first write.
  before(/INSERT INTO households/, async () => { resultB = await importGuests(sheetB, origin, { expectPlan: previewB.plan, token: 'b' }); });
  const resultA = await importGuests(sheetA, origin, { expectPlan: previewA.plan, token: 'a' });
  assert.equal(resultB.refused, undefined);
  assert.ok(!resultB.problems.some((p) => /stopped|changed while/.test(p)), 'B saved in full');
  assert.match(resultA.problems[0], /guest list changed while this import was saving/);
  const cy = await one("SELECT status FROM people WHERE id = 'H1-3'");
  assert.equal(cy.status, 'invited');
  const invited = (await all("SELECT event FROM invitations WHERE person_id = 'H1-3'")).map((x) => x.event).sort();
  assert.deepEqual(invited, [...slugs].sort(), 'Cy is still invited to every event, as B’s preview said');
  assert.equal((await one("SELECT email FROM households WHERE id = 'H1'")).email, null, 'none of A was saved');
});

test('an Apply on its own still saves in full, and a later Apply works from the mark it left', async () => {
  await site();
  const first = await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin);
  assert.ok(!first.problems.some((p) => /stopped|changed while/.test(p)));
  const next = sheet(person('H1', 'H1-1', 'Ann', 'ann@example.com'));
  const preview = await importGuests(next, origin, { preview: true });
  const second = await importGuests(next, origin, { expectPlan: preview.plan, token: 't2' });
  assert.ok(!second.problems.some((p) => /stopped|changed while/.test(p)));
  assert.equal((await one("SELECT email FROM households WHERE id = 'H1'")).email, 'ann@example.com');
});

async function useAllSaves(id) {
  for (let i = 0; i < auth.REPLY_SAVES_PER_DAY; i++) assert.equal(await auth.takeReplySave(id), true);
  assert.equal(await auth.takeReplySave(id), false, `${id} has used the day’s saves`);
}

test('a new link from an import starts that household’s reply saves fresh', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Al'), person('H2', 'H2-1', 'Bo')), origin);
  await useAllSaves('H1');
  await useAllSaves('H2');
  // Al leaves H1, so the preview offers H1 a new link.
  const next = sheet(person('H1', 'H1-1', 'Ann'));
  const preview = await importGuests(next, origin, { preview: true });
  const r = await importGuests(next, origin, { expectPlan: preview.plan, token: 't3', newLinksFor: ['H1'] });
  assert.deepEqual(r.links.map((l) => l.id), ['H1']);
  assert.equal(await auth.takeReplySave('H1'), true, 'the family with the new link can save');
  assert.equal(await auth.takeReplySave('H2'), false, 'a household with no new link keeps its count');
});

test('New links for unopened households start each one’s reply saves fresh', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H2', 'H2-1', 'Bo')), origin);
  await db().prepare("UPDATE households SET opened_at = datetime('now') WHERE id = 'H2'").run();
  await useAllSaves('H1');
  await useAllSaves('H2');
  const r = await newLinksForUnopened(origin);
  assert.deepEqual(r.links.map((l) => l.id), ['H1']);
  assert.equal(await auth.takeReplySave('H1'), true);
  assert.equal(await auth.takeReplySave('H2'), false, 'a household that opened its link keeps it, and its count');
});
