// Guards for guest list imports and replies that could hand one guest's answers, link or note to someone
// else, or count people who aren't coming. Each runs the site's own code on the local stand-in for D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { kitCopy } from './support/sample-shape.mjs';

const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply, saveOpenReply } = await import('../src/lib/rsvp.ts');
const { importGuests, summary, householdStatuses } = await import('../src/lib/admin.ts');
const { readSheet, planImport } = await import('../src/lib/sheet.ts');
const { sha256 } = await import('../src/lib/auth.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', ...slugs.map(col)].join(',');
const all = slugs.map(() => 'Y');
const person = (hid, pid, first, last = 'Tester', plus = 0) => [hid, pid, first, last, 'adult', plus, '', ...all].join(',');
const family = (hid, last, size) => [hid, '', '', last, 'adult', 0, size, ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const count = (sql, ...args) => db().prepare(sql).bind(...args).first('n');
const one = async (sql, ...args) => ({ ...(await db().prepare(sql).bind(...args).first()) });

/** Answers yes (or no) for every listed person in the household, as its own form would send it. */
async function reply(hid, v = 'yes', extra = {}) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  const listed = h.people.filter((p) => !p.plus_one_of);
  f.set('by', listed[0]?.id ?? '');
  for (const p of listed) for (const s of slugs) f.set(`a:${p.id}:${s}`, v);
  for (const [k, val] of Object.entries(extra)) f.set(k, val);
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}

test('a family row can’t take over a person who moved to another household, or their answers', async () => {
  await site();
  await importGuests(sheet(person('X1', 'X1-1', 'Ann'), person('X1', 'X1-2', 'Bo'), person('X2', 'X2-1', 'Cy')), origin);
  // Bo moves to X2 under the same id, which the kit allows, and X2 says yes for both.
  const moved = await importGuests(sheet(person('X1', 'X1-1', 'Ann'), person('X2', 'X2-1', 'Cy'), person('X2', 'X1-2', 'Bo')), origin);
  assert.equal(moved.moves.length, 1);
  await reply('X2');
  const before = await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'X1-2'");
  assert.equal(before, slugs.length);

  const preview = await importGuests(sheet(family('X1', 'Tester', 3)), origin, { preview: true });
  assert.equal(preview.blockers.length, 1);
  assert.match(preview.blockers[0], /X1-2 is already Bo Tester in household X2/);
  const applied = await importGuests(sheet(family('X1', 'Tester', 3)), origin);
  assert.equal(applied.previewOnly, true);
  assert.deepEqual(await one("SELECT household_id, first FROM people WHERE id = 'X1-2'"), { household_id: 'X2', first: 'Bo' });
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'X1-2'"), before);
});

test('a household_id reused for new people starts over, with none of the old reply, note or link', async () => {
  await site();
  await importGuests(sheet(person('H5', 'H5-1', 'Ann')), origin, { codeFor: () => 'old-link-code' });
  await db().prepare("UPDATE households SET opened_at = datetime('now') WHERE id = 'H5'").run();
  await reply('H5', 'yes', { access: 'Dietary or accessibility need', note: 'a private note' });
  assert.equal((await one("SELECT note FROM households WHERE id = 'H5'")).note, 'a private note');

  const next = sheet(person('H5', 'H5-9', 'Zed', 'Ng'));
  const preview = await importGuests(next, origin, { preview: true });
  assert.deepEqual(preview.restarted, [{ id: 'H5', name: 'Zed Ng' }]);
  assert.equal(preview.newLinks, 1);

  const done = await importGuests(next, origin, { codeFor: () => 'new-link-code' });
  assert.equal(done.links.length, 1);
  const h = await one("SELECT * FROM households WHERE id = 'H5'");
  assert.equal(h.name, 'Zed Ng');
  for (const k of ['coming', 'note', 'access_note', 'changed_by', 'changed_at', 'opened_at']) assert.equal(h[k], null, k);
  assert.equal(h.code_hash, await sha256('link:new-link-code'));
  assert.equal(await count('SELECT COUNT(*) AS n FROM households WHERE code_hash = ?', await sha256('link:old-link-code')), 0);
  // Ann's answers stay with Ann, who no longer counts.
  assert.equal((await one("SELECT status FROM people WHERE id = 'H5-1'")).status, 'uninvited');
  const s = await summary();
  assert.ok(s.counts.every((c) => c.yesAdults === 0));
});

test('a household that keeps one of its people keeps its link and reply', async () => {
  await site();
  await importGuests(sheet(person('H6', 'H6-1', 'Ann')), origin);
  await reply('H6');
  const r = await importGuests(sheet(person('H6', 'H6-1', 'Ann'), person('H6', 'H6-2', 'Bo')), origin);
  assert.deepEqual(r.restarted, []);
  assert.equal(r.links.length, 0);
  assert.equal((await one("SELECT coming FROM households WHERE id = 'H6'")).coming, 1);
});

// How long a step takes depends on the machine and on what else runs beside it, so these compare a list with
// how the same list four times as long goes, on the same machine and in the same run: work that grows with
// the list takes about four times as long, and a search of every person for every household about sixteen.
// They still run only in the kit itself, so no host's deploy waits on them.
test('planning a sheet and the Replies page take about four times as long for a list four times as long, not sixteen', { skip: !kitCopy && 'timing checks run only in the kit itself' }, async () => {
  // Households of two or three people.
  const sheetOf = (people) => {
    const rows = [];
    for (let h = 1; rows.length < people; h++) for (let n = 1; n <= (h % 2 ? 3 : 2) && rows.length < people; n++) rows.push(person(`H${h}`, `H${h}-${n}`, `P${n}`, `L${h}`));
    return sheet(...rows);
  };
  // Counted in time this process spent working, which other programs taking turns on the machine don't add
  // to. Windows counts it only every 16 ms or so, so each step runs again and again for a quarter of a second
  // of that time, and the time for one run is the average.
  const timed = (fn) => {
    const start = process.cpuUsage();
    let runs = 0;
    let used;
    do {
      fn();
      runs += 1;
      used = process.cpuUsage(start);
    } while (used.user + used.system < 250_000);
    return (used.user + used.system) / 1000 / runs;
  };
  const measure = async (people) => {
    const csv = sheetOf(people);
    const existing = readSheet(csv).rows.map((r) => ({ id: r.cells.person_id, household_id: r.cells.household_id, first: r.cells.first, last: r.cells.last, plus_one_of: null, status: 'invited' }));
    const p = planImport(readSheet(csv).rows, existing);
    assert.equal(p.households.reduce((n, h) => n + h.people.length, 0), people);
    const planMs = timed(() => planImport(readSheet(csv).rows, existing));
    await site();
    await importGuests(csv, origin);
    await db().prepare(`INSERT INTO replies (person_id, event, attending) SELECT p.id, i.event, (abs(random()) % 2) FROM people p JOIN invitations i ON i.person_id = p.id`).run();
    const s = await summary();
    assert.equal(householdStatuses(s).size, p.households.length);
    return { planMs, statusMs: timed(() => householdStatuses(s)), households: p.households.length };
  };
  // Once first, so the timed runs below all use code Node has already made fast.
  await measure(375);
  const small = await measure(375);
  const large = await measure(1500);
  assert.equal(large.households, 600);
  console.log(`Plan: ${small.planMs.toFixed(1)} ms for 375 people, ${large.planMs.toFixed(1)} ms for 1,500. Statuses: ${small.statusMs.toFixed(1)} ms for ${small.households} households, ${large.statusMs.toFixed(1)} ms for 600.`);
  const grows = (a, b) => b / a;
  assert.ok(grows(small.planMs, large.planMs) < 12, `planning took ${small.planMs} ms for 375 people and ${large.planMs} ms for 1,500`);
  assert.ok(grows(small.statusMs, large.statusMs) < 12, `statuses took ${small.statusMs} ms for ${small.households} households and ${large.statusMs} ms for 600`);
});

test('a household whose only person moved away is marked uninvited, and its form saves nothing', async () => {
  await site();
  await importGuests(sheet(person('A1', 'A1-1', 'Ann'), person('B1', 'B1-1', 'Bo')), origin);
  const next = sheet(person('A1', 'A1-1', 'Ann'), person('A1', 'B1-1', 'Bo'));
  const preview = await importGuests(next, origin, { preview: true });
  assert.deepEqual(preview.emptied.map((h) => h.id), ['B1']);
  // An open form from before the move has nobody left to answer for.
  const stale = await loadHousehold('B1');
  await importGuests(next, origin);
  assert.deepEqual(await one("SELECT status, code_hash FROM households WHERE id = 'B1'"), { status: 'uninvited', code_hash: null });
  const empty = await saveHouseholdReply(stale.household, [], [], new FormData());
  assert.ok(empty.missing.length > 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE coming IS NOT NULL"), 0);
});

test('a listed person whose id ends like a guest id can’t crash a reply that names a guest', async () => {
  await site();
  const blocked = await importGuests(sheet(person('H2', 'H2-1', 'Ann', 'Tester', 1), person('H2', 'H2-1-g1', 'Bo')), origin);
  assert.equal(blocked.blockers.length, 1);
  assert.equal(await count('SELECT COUNT(*) AS n FROM people'), 0);
  // A list imported before this check could still hold such a person, so the save skips that guest.
  await importGuests(sheet(person('H2', 'H2-1', 'Ann', 'Tester', 1)), origin);
  await db().prepare("INSERT INTO people (id, household_id, first, last, sort) VALUES ('H2-1-g1', 'H2', 'Bo', 'Tester', 1)").run();
  await db().prepare("INSERT INTO invitations (person_id, event) SELECT 'H2-1-g1', event FROM invitations WHERE person_id = 'H2-1'").run();
  const r = await reply('H2', 'yes', { 'plus:H2-1:1': 'Jo Park' });
  assert.deepEqual(r, { missing: [] });
  assert.equal((await one("SELECT first FROM people WHERE id = 'H2-1-g1'")).first, 'Bo');
});

test('two people with the same name and no person_id stop the import before anything changes', async () => {
  await site();
  const r = await importGuests(sheet(person('H1', '', 'John', 'Smith'), person('H1', '', 'John', 'Smith')), origin);
  assert.equal(r.blockers.length, 1);
  assert.equal(await count('SELECT COUNT(*) AS n FROM people'), 0);
});

test('lowering plus_ones_allowed takes off a named guest above the new limit', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann', 'Lee', 1)), origin);
  await reply('H1', 'yes', { 'plus:H1-1:1': 'Jo Park' });
  assert.equal((await summary()).counts[0].yesAdults, 2);
  const next = sheet(person('H1', 'H1-1', 'Ann', 'Lee', 0));
  const preview = await importGuests(next, origin, { preview: true });
  assert.deepEqual(preview.guestsRemoved, [{ name: 'Jo Park', of: 'Ann Lee', allowed: 0 }]);
  await importGuests(next, origin);
  assert.equal(await count('SELECT COUNT(*) AS n FROM people WHERE plus_one_of IS NOT NULL'), 0);
  assert.ok((await summary()).counts.every((c) => c.yesAdults === 1));
});

test('a shared-password reply sent again with the same email counts once and shows what it replaced', async () => {
  await site();
  const send = (name, email, adults) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ name, email, attending: 'yes', adults: String(adults), children: '0' })) f.set(k, v);
    return saveOpenReply(f);
  };
  await send('Pat Lee', 'pat@example.com', 1);
  await db().prepare("UPDATE open_replies SET created_at = datetime('now', '-1 hour')").run();
  await send('Pat and Sam Lee', 'PAT@example.com', 2);
  const s = await summary();
  assert.equal(s.openCount.replies, 1);
  assert.equal(s.openCount.yesAdults, 2);
  const older = s.open.find((o) => o.name === 'Pat Lee');
  assert.equal(older.replacedBy.name, 'Pat and Sam Lee');
  const csv = await (await exportCsv({ params: { kind: 'open' } })).text();
  assert.match(csv, /Pat Lee,.*no, replaced by the newer reply from Pat and Sam Lee/);
});

test('a shared-password reply counts at most 20 people in all', async () => {
  await site();
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Big Group', email: 'big@example.com', attending: 'yes', adults: '21', children: '0' })) f.set(k, v);
  const r = await saveOpenReply(f);
  assert.equal(r.created, undefined);
  assert.match(r.missing.join(' '), /20 people in all/);
  assert.equal(await count('SELECT COUNT(*) AS n FROM open_replies'), 0);
});

test('someone taken off the sheet keeps their answers through the household’s next save', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo')), origin);
  await reply('H1');
  await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin);
  await reply('H1', 'no');
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'H1-2' AND attending = 1"), slugs.length);
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo')), origin);
  assert.ok((await summary()).counts.every((c) => c.yesAdults === 1 && c.no === 1));
});

test('a Y or N column of the host’s own is skipped, while one named like an event stops the import', async () => {
  await site();
  const own = [header + ',thank_you_sent', person('H1', 'H1-1', 'Ann') + ',Y'].join('\n');
  const r = await importGuests(own, origin, { preview: true });
  assert.deepEqual(r.blockers, []);
  assert.match(r.problems.join(' '), /thank_you_sent/);
  const typo = [header + `,${col(slugs[0])}s`, person('H1', 'H1-1', 'Ann') + ',Y'].join('\n');
  assert.equal((await importGuests(typo, origin, { preview: true })).blockers.length, 1);
});
