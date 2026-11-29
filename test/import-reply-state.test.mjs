// Guards for what an import leaves behind for a household's reply: whether it shows as having replied when
// answers count again, a reply form opened before an import that changed the household, and the answers of
// a person moved while a long import is saved in parts. Each runs the site's own code on the local stand-in
// for D1, and fails if the problem comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold, setSetting } = await import('../src/lib/db.ts');
const { saveHouseholdReply, householdAnswered } = await import('../src/lib/rsvp.ts');
const { importGuests, summary, householdStatuses } = await import('../src/lib/admin.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const container = await experimental_AstroContainer.create();
const rsvpPage = (await import('../src/pages/rsvp.astro')).default;

const events = config.events;
const slugs = events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'first', 'last', 'status', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (h, p, first, status = 'invited') => [h, p, first, 'Tester', status, ...slugs.map(() => 'Y')].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  return globalThis.testEnv.DB;
}
/** Previews, then applies what the preview showed, the way the Guest list page does. */
async function apply(csv) {
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  const done = await importGuests(csv, origin, { expectPlan: preview.plan });
  return { preview, done };
}
/** A reply form as the household's page sends it, every listed person answering `answer`. */
async function form(hid, by, answer = 'yes', extra = {}) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', by);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, answer);
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return f;
}
async function send(hid, f) {
  const h = await loadHousehold(hid);
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}
async function rsvpText(hid) {
  const request = new Request(`${origin}/rsvp/`, { headers: { 'cf-connecting-ip': '192.0.2.1' } });
  const res = await container.renderToResponse(rsvpPage, { request, locals: { session: { r: 'household', h: hid, v: 'x', exp: Date.now() + 3600_000 }, returnTo: '/' } });
  return text(await res.text());
}

test('a household whose earlier reply comes back with it shows as having replied, on the guest pages and in the downloads', async () => {
  await site();
  await apply(sheet(row('A', 'A-1', 'Ann'), row('Z', 'Z-1', 'Zed')));
  await send('A', await form('A', 'A-1'));
  await apply(sheet(row('A', 'A-1', 'Ann', 'uninvited'), row('Z', 'Z-1', 'Zed')));
  assert.equal((await db().prepare("SELECT coming FROM households WHERE id = 'A'").first()).coming, null);
  const { preview } = await apply(sheet(row('A', 'A-1', 'Ann'), row('Z', 'Z-1', 'Zed')));
  assert.deepEqual(preview.comingBack.map((h) => h.id), ['A'], 'the preview says its earlier reply comes back with it');

  const h = await loadHousehold('A');
  const s = await summary();
  assert.equal(s.counts[0].yesAdults, 1, 'Ann’s yes counts again');
  assert.equal(householdStatuses(s).get('A'), 'Coming');
  assert.equal(h.household.coming, 1, 'the household shows as having replied, as its answers say');
  assert.equal(householdAnswered({ ...h, events }), true);

  const csv = await (await exportCsv({ params: { kind: 'households' } })).text();
  const [cols, ...lines] = csv.replace(/^﻿/, '').trim().split(/\r?\n/).map((l) => l.split(','));
  const ann = lines.find((l) => l[0] === 'A');
  assert.equal(ann[cols.indexOf('coming')], 'yes', 'the downloaded households list agrees with the Replies page');

  await setSetting('rsvp_closed', '1');
  const page = await rsvpText('A');
  assert.doesNotMatch(page, /We don.t have a reply from you/, 'once replies close, the guest still sees the reply that counts');
  assert.match(page, /Your reply/);
});

test('a household that starts over clears the earlier answers of the people listed in it, as the preview says', async () => {
  await site();
  await apply(sheet(row('A', 'A-1', 'Ann'), row('Z', 'Z-1', 'Zed')));
  await send('A', await form('A', 'A-1'));
  // Bo joins, then Ann is taken off, then the household is listed with Ann alone, which is a new household.
  await apply(sheet(row('A', 'A-1', 'Ann'), row('A', 'A-2', 'Bo'), row('Z', 'Z-1', 'Zed')));
  await apply(sheet(row('A', 'A-2', 'Bo'), row('Z', 'Z-1', 'Zed')));
  const { preview } = await apply(sheet(row('A', 'A-1', 'Ann'), row('Z', 'Z-1', 'Zed')));
  assert.deepEqual(preview.restarted.map((h) => h.id), ['A'], 'the preview says its earlier reply is cleared');
  assert.deepEqual(preview.addedPeople, [], 'nobody is said to come back with answers that count');

  const h = await loadHousehold('A');
  const s = await summary();
  assert.equal(s.counts[0].yesAdults, 0, 'Ann’s old yes no longer counts');
  assert.equal(householdStatuses(s).get('A'), 'No reply');
  assert.equal(h.household.coming, null);
  assert.equal(householdAnswered({ ...h, events }), false);
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'A-1'").first()).n, 0);
});

test('a reply form opened before an import that changed the household is refused, so a cleared note stays cleared', async () => {
  await site();
  await apply(sheet(row('A', 'A-1', 'Ann'), row('A', 'A-2', 'Bo'), row('Z', 'Z-1', 'Zed')));
  await send('A', await form('A', 'A-2', 'yes', { access: 'on', access_detail: 'Bo: insulin in the fridge' }));
  // Ann opens the form, which shows Bo's words in the box.
  const stale = await form('A', 'A-1', 'yes', { access: 'on', access_detail: 'Bo: insulin in the fridge' });
  // Bo is taken off, so the import clears the note Bo wrote and asks the household to finish again.
  const { done } = await apply(sheet(row('A', 'A-1', 'Ann'), row('Z', 'Z-1', 'Zed')));
  assert.equal(done.clearedNotes.length, 1);
  const saved = await send('A', stale);
  assert.equal(saved.stale, 'changed', 'the form from before the import is refused, as one from before another save is');
  const h = (await loadHousehold('A')).household;
  assert.equal(h.access_note, null);
  assert.equal(h.needs_reconfirm, 1);

  // A form opened after the import saves as usual.
  assert.notEqual((await send('A', await form('A', 'A-1'))).stale, 'changed');

  // Importing the same sheet again changes nothing for the household, so a form open meanwhile still saves.
  const open = await form('A', 'A-1', 'no');
  await apply(sheet(row('A', 'A-1', 'Ann'), row('Z', 'Z-1', 'Zed')));
  assert.notEqual((await send('A', open)).stale, 'changed', 'an import that changes nothing doesn’t turn away a form that’s open');
});

test('answers saved from the old household while a long import runs don’t follow a person it moves', async () => {
  const d1 = await site();
  const filler = Array.from({ length: 220 }, (_, i) => row(`F${i}`, `F${i}-1`, `F${i}`));
  await apply(sheet(row('A', 'A-1', 'Ann'), row('A', 'A-2', 'Max'), ...filler, row('B', 'B-1', 'Bea')));
  // Max moves from A to B, listed late, so the import is saved in several batches.
  const second = sheet(...filler, row('B', 'B-1', 'Bea'), row('B', 'A-2', 'Max'), row('A', 'A-1', 'Ann'));
  const preview = await importGuests(second, origin, { preview: true });
  assert.deepEqual(preview.moves.map((m) => m.id), ['A-2']);
  const real = d1.batch.bind(d1);
  let saves = 0;
  d1.batch = async (stmts) => {
    const out = await real(stmts);
    // Between the import's batches, household A's page, with Max still in it, saves a reply.
    const where = (await real([d1.prepare("SELECT household_id AS h FROM people WHERE id = 'A-2'")]))[0].results[0]?.h;
    if (where === 'A' && stmts.length > 1) {
      d1.batch = real;
      const r = await send('A', await form('A', 'A-2'));
      if (!r.stale && !r.missing?.length) saves++;
      d1.batch = hooked;
    }
    return out;
  };
  const hooked = d1.batch;
  await importGuests(second, origin, { expectPlan: preview.plan });
  d1.batch = real;
  assert.ok(saves > 0, 'a reply was saved between the import’s batches');
  assert.equal((await db().prepare("SELECT household_id AS h FROM people WHERE id = 'A-2'").first()).h, 'B');
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'A-2'").first()).n, 0, 'a moved person starts with no answers, as the preview says');
  const b = await loadHousehold('B');
  assert.equal(householdAnswered({ ...b, events }), false);
});
