// Guards for a long Apply on the Guest list page that doesn't finish in one go: the Worker stops between two
// of its write batches, as on Cloudflare's Error 1102 page, or the host presses Delete everything while it is
// still saving. No household may be left half done, and nothing may come back after Delete everything. Each
// one fails if the problem comes back. Runs the site's own code on the local stand-in for D1.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, deleteEverything } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const origin = 'https://x.test';
// Long enough to need several write batches, whatever the site's events.
const ids = Array.from({ length: 200 }, (_, i) => `H${i}`);
const header = ['household_id', 'person_id', 'first', 'last', 'email', ...slugs.map(col)].join(',');
/** The guest list, first as imported, then with emails added and every first name spelled out. */
const csv = (second) => [header, ...ids.flatMap((h) => ['A', 'B', 'C', 'D'].map((first, n) =>
  [h, `${h}-${n + 1}`, second ? `${first}lex` : first, 'Tester', second && n === 0 ? `${h.toLowerCase()}@example.com` : '', ...slugs.map(() => 'Y')].join(',')))].join('\n');
const sqlite = () => globalThis.testEnv.DB.sqlite;

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
/** Sends every question the household's page shows with yes, the way a guest would. */
async function answerAll(hid) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', `${hid}-1`);
  for (const i of h.invitations) f.set(`a:${i.person_id}:${i.event}`, 'yes');
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}

test('an Apply that stops between write batches leaves each household as it was or as the sheet says', async () => {
  await site();
  const first = await importGuests(csv(false), origin, { preview: true });
  await importGuests(csv(false), origin, { expectPlan: first.plan });
  for (const h of ids) assert.deepEqual((await answerAll(h)).missing, []);

  const second = await importGuests(csv(true), origin, { preview: true });
  const d1 = globalThis.testEnv.DB;
  const real = d1.batch.bind(d1);
  let writes = 0;
  d1.batch = async (stmts) => {
    if (stmts.some((x) => /^\s*(INSERT|UPDATE|DELETE)/i.test(x.sql)) && ++writes === 2) throw new Error('Worker exceeded CPU time limit');
    return real(stmts);
  };
  const stopped = await importGuests(csv(true), origin, { expectPlan: second.plan });
  d1.batch = real;
  assert.match(stopped.problems[0], /The import stopped partway/);

  const state = sqlite().prepare(`SELECT h.id, h.email IS NOT NULL AS mailed, SUM(p.first LIKE '%lex') AS renamed,
    (SELECT COUNT(*) FROM invitations i JOIN people q ON q.id = i.person_id WHERE q.household_id = h.id) AS invited
    FROM households h JOIN people p ON p.household_id = h.id GROUP BY h.id`).all();
  const done = state.filter((h) => h.mailed);
  assert.ok(done.length > 0 && done.length < ids.length, 'the Apply stopped partway through the list');
  for (const h of state) {
    assert.equal(h.renamed, h.mailed ? 4 : 0, `household ${h.id} is saved whole or not at all`);
    assert.equal(h.invited, 4 * slugs.length, `everyone in household ${h.id} is still invited`);
  }
  // Each household opens its page while the import is unfinished and sends what it shows.
  for (const h of ids) assert.deepEqual((await answerAll(h)).missing, []);
  assert.equal(sqlite().prepare('SELECT COUNT(*) AS n FROM replies WHERE attending = 1').get().n, ids.length * 4 * slugs.length, 'nobody’s answers were lost');

  // Importing the same sheet again finishes the job.
  const again = await importGuests(csv(true), origin, { preview: true });
  await importGuests(csv(true), origin, { expectPlan: again.plan });
  assert.equal(sqlite().prepare('SELECT COUNT(*) AS n FROM households WHERE email IS NOT NULL').get().n, ids.length);
});

test('Delete everything pressed while an Apply is saving keeps the rest of the Apply from bringing guests back', async () => {
  await site();
  const sheet = [header, ...ids.map((h) => [h, `${h}-1`, 'A', 'Tester', `${h.toLowerCase()}@example.com`, ...slugs.map(() => 'Y')].join(','))].join('\n');
  const preview = await importGuests(sheet, origin, { preview: true });
  const d1 = globalThis.testEnv.DB;
  const real = d1.batch.bind(d1);
  d1.batch = async (stmts) => {
    const out = await real(stmts);
    if (stmts.some((x) => /^\s*INSERT INTO households/i.test(x.sql))) {
      d1.batch = real;
      await deleteEverything();
    }
    return out;
  };
  const result = await importGuests(sheet, origin, { expectPlan: preview.plan });
  d1.batch = real;
  assert.match(result.problems[0], /Delete everything was used on the Settings page while this import was saving/);
  assert.deepEqual(result.links, [], 'no personal link is shown or saved');
  for (const table of ['households', 'people', 'invitations']) assert.equal(sqlite().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);

  // After Delete everything, the host can still import a guest list again.
  const fresh = await importGuests(sheet, origin, { preview: true });
  const done = await importGuests(sheet, origin, { expectPlan: fresh.plan });
  assert.equal(done.links.length, ids.length);
});
