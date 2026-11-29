// Guards for an Apply that runs long or meets a reply saved while it runs: a household id change is never split
// across two batches, so a run stopped between them leaves no link that opens nothing, and a guest named during
// an import that lowers plus_ones_allowed is taken off with the rest. Each runs the site's own code on the local
// stand-in for D1, and fails if the problem comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, summary } = await import('../src/lib/admin.ts');
const { sha256 } = await import('../src/lib/auth.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'plus_ones_allowed', ...slugs.map(col)].join(',');
const person = (hid, pid, first, plus = 0) => [hid, pid, first, 'Tester', plus, ...slugs.map(() => 'Y')].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  return globalThis.testEnv.DB;
}
const count = async (sql) => (await db().prepare(sql).first()).n;

test('a long list of household id changes stopped between batches leaves every sent link working', async () => {
  const d1 = await site();
  const ids = Array.from({ length: 240 }, (_, i) => String(i + 1).padStart(3, '0'));
  // Ids with a leading zero that a spreadsheet strips on the way back. Zia leaving puts a statement first.
  await importGuests(sheet(...ids.map((id) => person(`0${id}`, `P${id}-1`, `N${id}`)), person('Z', 'Z-1', 'Zed'), person('Z', 'Z-2', 'Zia')), origin, { codeFor: (h) => `code-${h}` });
  const second = sheet(...ids.map((id) => person(`${Number(id)}`, `P${id}-1`, `N${id}`)), person('Z', 'Z-1', 'Zed'));
  const preview = await importGuests(second, origin, { preview: true });
  assert.equal(preview.householdRenames.length, ids.length);
  // The Worker stops after the first write batch, as Cloudflare's Error 1102 would.
  const real = d1.batch.bind(d1);
  let writes = 0;
  d1.batch = async (stmts) => {
    if (stmts.some((s) => /^\s*(INSERT|UPDATE|DELETE)/i.test(s.sql)) && ++writes === 2) throw new Error('Worker exceeded CPU time limit');
    return real(stmts);
  };
  const stopped = await importGuests(second, origin, { expectPlan: preview.plan });
  d1.batch = real;
  assert.match(stopped.problems[0], /stopped partway/);
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE code_hash LIKE 'moving:%'"), 0, 'no household is left halfway through its id change');
  const again = await importGuests(second, origin, { preview: true });
  await importGuests(second, origin, { expectPlan: again.plan });
  for (const id of ids) {
    const h = await db().prepare("SELECT id FROM households WHERE code_hash = ? AND status = 'invited'").bind(await sha256(`link:code-0${id}`)).first();
    assert.equal(h?.id, `${Number(id)}`, `the link sent to household 0${id} opens it`);
  }
});

test('a link left marked as moving is put right by the next import', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin, { codeFor: () => 'sent' });
  await db().prepare("UPDATE households SET code_hash = 'moving:' || code_hash WHERE id = 'H1'").run();
  const preview = await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin, { preview: true });
  await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin, { expectPlan: preview.plan });
  const h = await db().prepare("SELECT id FROM households WHERE code_hash = ?").bind(await sha256('link:sent')).first();
  assert.equal(h?.id, 'H1');
});

test('a guest named while an import lowers plus_ones_allowed is taken off and doesn’t count', async () => {
  const d1 = await site();
  await importGuests(sheet(person('P', 'P-1', 'Ann', 1)), origin);
  const csv = sheet(person('P', 'P-1', 'Ann', 0));
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.guestsRemoved, [], 'Ann has named nobody yet');
  // The reply lands after the Apply has read the guest list and before it writes.
  const real = d1.batch.bind(d1);
  d1.batch = async (stmts) => {
    const out = await real(stmts);
    d1.batch = real;
    const h = await loadHousehold('P');
    const f = new FormData();
    f.set('rev', h.household.rev ?? '');
    f.set('by', 'P-1');
    for (const s of slugs) f.set(`a:P-1:${s}`, 'yes');
    f.set('bring:P-1:1', 'yes');
    f.set('plus:P-1:1', 'Pat Plus');
    assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
    return out;
  };
  await importGuests(csv, origin, { expectPlan: preview.plan });
  d1.batch = real;
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE plus_one_of = 'P-1'"), 0);
  const c = (await summary()).counts.find((x) => x.slug === slugs[0]);
  assert.equal(c.yesAdults + c.yesKids, 1, 'only Ann counts');
});
