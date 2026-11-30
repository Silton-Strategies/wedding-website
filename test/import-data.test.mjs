// Guards for the guest list data: a family listed by size resized after it replied, people and places added
// back, links an Apply saved but never showed, names left behind by Delete everything and Erase, a plus-one
// saved during an import, sheets with repeated or unknown headers, accents written two ways, the preview's
// counts and detail changes, a household renamed with a column of the host's own, double replies through the
// shared password, replies closing mid-save, the error log, the byte order mark on downloads and the index
// on sign-in counts. Each runs the site's own code on the local stand-in for D1, and fails if the problem comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold, setSetting } = await import('../src/lib/db.ts');
const { saveHouseholdReply, saveOpenReply, householdAnswered, greetingName } = await import('../src/lib/rsvp.ts');
const { importGuests, newLinksForUnopened, deleteHousehold, deleteEverything, summary, guestListSheet, scrubbed } = await import('../src/lib/admin.ts');
const { readSheet } = await import('../src/lib/sheet.ts');
const { sha256 } = await import('../src/lib/auth.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const events = config.events;
const slugs = events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', 'email', 'phone', 'status', ...slugs.map(col)].join(',');
const person = (hid, pid, first, last = 'Tester', { plus = 0, email = '', phone = '', status = '', name = '', events: ev = all } = {}) =>
  [hid, pid, name, first, last, 'adult', plus, '', '', email, phone, status, ...ev].join(',');
const family = (hid, last, size, kids = '', { name = '', email = '' } = {}) => [hid, '', name, '', last, 'adult', 0, size, kids, email, '', '', ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  return globalThis.testEnv.DB;
}
const count = async (sql, ...args) => (await db().prepare(sql).bind(...args).first()).n;
const opens = async (code) => (await db().prepare("SELECT id FROM households WHERE code_hash = ? AND status = 'invited'").bind(await sha256(`link:${code}`)).first())?.id ?? null;
/** Previews, then applies what the preview showed, the way the Guest list page does. */
async function apply(csv, opts = {}) {
  const preview = await importGuests(csv, origin, { preview: true });
  const done = preview.blockers.length ? null : await importGuests(csv, origin, { expectPlan: preview.plan, ...opts });
  return { preview, done };
}
/** A family listed by size replies with numbers: `numbers[slug]` is a count, or { adults, children }. */
async function replyCounts(hid, numbers) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  for (const [slug, n] of Object.entries(numbers)) {
    if (typeof n === 'number') f.set(`n:${slug}`, String(n));
    else { f.set(`n:${slug}:adults`, String(n.adults)); f.set(`n:${slug}:children`, String(n.children)); }
  }
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}
async function replyNamed(hid, by, answer = () => 'yes', extra = {}) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', by);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, answer(p, s));
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}
const countsFor = async (slug) => (await summary()).counts.find((c) => c.slug === slug);
const answered = async (hid) => {
  const h = await loadHousehold(hid);
  return householdAnswered({ ...h, events });
};
async function render(form, path = '/admin/guest-list/') {
  const init = { method: form ? 'POST' : 'GET', headers: {} };
  if (form) {
    init.body = new URLSearchParams(Object.entries(form));
    init.headers['content-type'] = 'application/x-www-form-urlencoded';
  }
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}${path}`, init), locals: { session: admin, returnTo: path } });
  return { res, html: await res.text() };
}

test('a counted family resized after it replied keeps its adults and children apart, and is asked about numbers that no longer fit', async () => {
  if (slugs.length < 2) return;
  await site();
  const [a, b] = slugs;
  const [ta, tb] = events.map((e) => e.title);
  await apply(sheet(family('H104', 'Osei', 5, 2)));
  // Places 1 to 3 are adults, 4 and 5 are children.
  const said = await replyCounts('H104', Object.fromEntries(slugs.map((s) => [s, s === a ? { adults: 2, children: 2 } : s === b ? { adults: 3, children: 0 } : { adults: 0, children: 0 }])));
  assert.deepEqual(said.missing, []);
  assert.deepEqual([(await countsFor(a)).yesAdults, (await countsFor(a)).yesKids], [2, 2]);

  // One adult can't come: 4 places, still 2 of them children.
  const { preview } = await apply(sheet(family('H104', 'Osei', 4, 2)));
  assert.equal(preview.recounted.length, 1);
  const r = preview.recounted[0];
  assert.ok(r.kept.includes(`${ta}, 2 adults and 2 children coming`), r.kept.join(' | '));
  assert.ok(r.cleared.includes(`${tb}, 3 adults coming`), r.cleared.join(' | '));
  assert.equal(r.asked, true);

  const first = await countsFor(a);
  assert.deepEqual([first.yesAdults, first.yesKids], [2, 2], 'the service keeps both children who said yes');
  const second = await countsFor(b);
  assert.deepEqual([second.yesAdults, second.yesKids, second.waiting], [0, 0, 4], 'three adults can’t fit two adult places, so the family is asked again');
  assert.equal(await answered('H104'), false);

  // Changing only how many are children moves no answer from an adult to a child either.
  await site();
  await apply(sheet(family('H7', 'Ito', 5, 2)));
  await replyCounts('H7', Object.fromEntries(slugs.map((s) => [s, s === a ? { adults: 2, children: 2 } : s === b ? { adults: 3, children: 0 } : { adults: 0, children: 0 }])));
  await apply(sheet(family('H7', 'Ito', 5, 1)));
  const svc = await countsFor(a);
  assert.deepEqual([svc.yesAdults, svc.yesKids], [0, 0], 'two children can’t fit one child place, so it is asked again, not counted as an adult');
  const eve = await countsFor(b);
  assert.deepEqual([eve.yesAdults, eve.yesKids, eve.waiting], [3, 0, 1], 'the three adults still count, and the new adult place is asked about');
});

test('places that come back to a counted family hold no old answers, so the family gives a new number', async () => {
  await site();
  const s = slugs[0];
  await apply(sheet(family('F', 'Fam', 5)));
  await replyCounts('F', Object.fromEntries(slugs.map((x) => [x, 5])));
  // The host hears it is really 3.
  await apply(sheet(family('F', 'Fam', 3)));
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id IN ('F-4', 'F-5')"), 0, 'answers on places taken away go with them');
  assert.equal(await answered('F'), false, '5 coming doesn’t fit 3 places, so the family is asked');
  await replyCounts('F', Object.fromEntries(slugs.map((x) => [x, 3])));
  // Later a cousin is coming after all.
  const { preview } = await apply(sheet(family('F', 'Fam', 5)));
  assert.deepEqual(preview.addedPeople, [], 'the numbered places aren’t listed as people');
  assert.deepEqual(preview.grown.map((g) => [g.from, g.to]), [[3, 5]]);
  assert.equal(preview.recounted[0].asked, true);
  const c = await countsFor(s);
  assert.deepEqual([c.yesPlaces, c.waiting], [3, 2]);
  assert.equal(await answered('F'), false);
});

test('a named person added back is shown with the earlier answers that count again', async () => {
  await site();
  await apply(sheet(person('L', 'L-1', 'Ann', 'Lee'), person('L', 'L-2', 'Bob', 'Lee')));
  await replyNamed('L', 'L-1', (p, s) => (s === slugs[0] ? 'yes' : 'no'));
  await apply(sheet(person('L', 'L-1', 'Ann', 'Lee')));
  const back = sheet(person('L', 'L-1', 'Ann', 'Lee'), person('L', 'L-2', 'Bob', 'Lee'));
  const { preview } = await apply(back);
  const bob = preview.addedPeople.find((p) => p.id === 'L-2');
  assert.deepEqual([...bob.earlier].sort(), events.map((e) => `${e.title} ${e.slug === slugs[0] ? 'yes' : 'no'}`).sort());
  assert.equal(await answered('L'), true, 'the rule the preview states: their answers count again');
  await apply(sheet(person('L', 'L-1', 'Ann', 'Lee')));
  const shown = text((await render({ action: 'preview', csv: back })).html);
  assert.match(shown, /Bob Lee \(Ann and Bob Lee\) comes back to the guest list with their earlier answers, which count again:/);
  assert.doesNotMatch(shown, /it’s asked to answer for them/);
});

test('after an Apply that stopped before showing its links, only those links are replaced, not ones already sent', async () => {
  await site();
  // Part 1 went out by email and nobody has opened it yet.
  const sent = (await apply(sheet(person('A', 'A-1', 'Ann')), { codeFor: () => 'sent-link-a' })).done;
  assert.equal(sent.links.length, 1);
  // Part 2's Apply saves its links, then the Worker is stopped before the page is shown.
  const csv2 = sheet(person('B', 'B-1', 'Bo'), person('C', 'C-1', 'Cy'));
  const p2 = await importGuests(csv2, origin, { preview: true });
  const stopped = await importGuests(csv2, origin, { expectPlan: p2.plan, token: 'part2', markUnshown: true });
  assert.equal(stopped.links.length, 2);
  const check = await newLinksForUnopened(origin, { preview: true, unshown: true });
  assert.deepEqual(check.households.map((h) => h.id).sort(), ['B', 'C']);

  const page = text((await render()).html);
  assert.match(page, /An import didn’t finish/);
  assert.match(page, /First import the same sheet again/);
  const made = text((await render({ action: 'unshown' })).html);
  assert.match(made, /2 new personal links/);
  assert.equal(await opens('sent-link-a'), 'A', 'the link already sent still works');
  assert.equal(await count("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'unshown:%'"), 0);
  assert.doesNotMatch(text((await render()).html), /An import didn’t finish/);

  // An Apply whose page shows its links leaves nothing to recover.
  const csv3 = sheet(person('D', 'D-1', 'Di'));
  const p3 = await importGuests(csv3, origin, { preview: true });
  const done = text((await render({ action: 'apply', csv: csv3, plan: p3.plan, token: 'part3' })).html);
  assert.match(done, /Save these personal links now/);
  assert.equal(await count("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'unshown:%'"), 0);
});

test('Delete everything and Erase leave no guest names in the settings an unfinished import keeps', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Ann', 'Lee')));
  const pending = [{ id: 'H1', name: 'Ann Lee', who: ['Bob Lee'], ids: ['H1-2'] }, { id: 'H2', name: 'Cy Kim', who: ['Di Kim'], ids: ['H2-2'] }];
  await setSetting('import_lost_people', JSON.stringify(pending));
  await deleteHousehold('H1');
  const left = await db().prepare("SELECT value FROM settings WHERE key = 'import_lost_people'").first();
  assert.deepEqual(JSON.parse(left.value).map((x) => x.id), ['H2']);
  await setSetting('import_applied', 'tok');
  await setSetting('unshown:tok', 'x');
  await setSetting('contact', 'Text Dana at 555-0123');
  await deleteEverything();
  assert.equal(await count("SELECT COUNT(*) AS n FROM settings WHERE key IN ('import_lost_people', 'import_applied', 'contact') OR key LIKE 'unshown:%'"), 0);
});

test('a form that names a guest an import has since taken away is refused, not saved without the guest', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Ann', 'Lee', { plus: 1 })));
  const before = await loadHousehold('H1');
  await apply(sheet(person('H1', 'H1-1', 'Ann', 'Lee', { plus: 0 })));
  const f = new FormData();
  f.set('rev', before.household.rev ?? '');
  f.set('by', 'H1-1');
  for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
  f.set('bring:H1-1:1', 'yes');
  f.set('plus:H1-1:1', 'Jo Park');
  // The whole save is refused, so the page shows the reply as it is now instead of saying it saved.
  assert.equal((await saveHouseholdReply(before.household, before.people, before.invitations, f)).stale, 'changed');
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE plus_one_of = 'H1-1'"), 0);
  assert.equal((await countsFor(slugs[0])).yesAdults, 0);
  // Sent again from the page as it is now, with no guest to name, it saves.
  const now = await loadHousehold('H1');
  f.set('rev', now.household.rev ?? '');
  f.delete('bring:H1-1:1'); f.delete('plus:H1-1:1');
  assert.deepEqual((await saveHouseholdReply(now.household, now.people, now.invitations, f)).missing, []);
  assert.equal((await countsFor(slugs[0])).yesAdults, 1);
});

test('two columns with the same name stop the import when the site reads them, and are noted otherwise', async () => {
  await site();
  const head = `${header},${col(slugs[0]).toUpperCase()}`;
  const p = await importGuests([head, `${person('H1', 'H1-1', 'Ann')},Y`].join('\n'), origin, { preview: true });
  assert.ok(p.blockers.some((b) => b.includes(`more than one ${col(slugs[0])} column`)), p.blockers.join('\n'));
  const notes = await importGuests([`${header},notes,Notes`, `${person('H1', 'H1-1', 'Ann')},a,b`].join('\n'), origin, { preview: true });
  assert.deepEqual(notes.blockers, []);
  assert.ok(notes.problems.some((x) => /more than one column named notes/.test(x)), notes.problems.join('\n'));
});

test('a sheet in its own layout gets one blocker naming the headers, and skipped rows share one line', async () => {
  await site();
  const own = ['First Name,Last Name,Email', ...Array.from({ length: 30 }, (_, i) => `A${i},Lee,a${i}@example.com`)].join('\n');
  const p = await importGuests(own, origin, { preview: true });
  assert.equal(p.blockers.filter((b) => /no household_id or first column/.test(b)).length, 1, p.blockers.join('\n'));
  assert.equal(p.problems.filter((x) => /so (it was|they were) skipped/.test(x)).length, 0, 'not a line for every row');
  // Rows that name a guest stop the import, because a household_id merged across a family's rows comes out
  // empty under its first row, and that family would be left off without anyone noticing.
  const some = await importGuests(sheet(person('', 'x', 'Ann'), person('', 'y', 'Bo'), person('H1', 'H1-1', 'Cy')), origin, { preview: true });
  assert.equal(some.blockers.filter((x) => /^Rows 2 and 3 have guests but no household_id/.test(x) && /Fill the household_id down/.test(x)).length, 1, some.blockers.join('\n'));
  const blank = await importGuests(sheet(person('', '', ''), person('', '', ''), person('H1', 'H1-1', 'Cy')), origin, { preview: true });
  assert.deepEqual(blank.blockers, []);
  assert.deepEqual(blank.problems.filter((x) => /skipped/.test(x)), ['Rows 2 and 3 need a household_id and a first name (or a family_size), so they were skipped.']);
});

test('a name written with a separate accent mark matches the same name written as one letter', async () => {
  await site();
  const nfc = 'José'.normalize('NFC');
  const nfd = 'José'.normalize('NFD');
  assert.notEqual(nfc, nfd);
  await apply(sheet(person('H1', '', nfc, 'Ruiz')));
  await replyNamed('H1', 'H1-1');
  const { preview } = await apply(sheet(person('H1', '', nfd, 'Ruiz')));
  assert.deepEqual([preview.restarted.length, preview.renames.length, preview.newLinks], [0, 0, 0]);
  assert.equal(readSheet(`first\n${nfd}`).rows[0].cells.first, nfc);
  assert.equal(await answered('H1'), true);
});

test('an unchanged sheet with a removed household shows no change in who is invited', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Ann'), person('H2', 'H2-1', 'Bo')));
  await db().prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = 'H2'").run();
  const p = await importGuests(await guestListSheet(), origin, { preview: true });
  for (const e of p.invited) assert.equal(e.now, e.after, `${e.title}: now ${e.now}, after ${e.after}`);
});

test('a sheet without household_name keeps names an earlier sheet gave, and the preview shows names and contacts that change', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Sam', 'Rivera', { name: 'The Rivera family', phone: '+1 555 555 0100' }), person('H1', 'H1-2', 'Lee', 'Rivera'),
    person('H2', 'H2-1', 'Pat', 'Marlow'), person('H2', 'H2-2', 'Rory', 'Marlow'), person('H2', 'H2-3', 'Kit', 'Marlow')));
  const noNames = (rows) => [header.replace('household_name,', ''), ...rows.map((r) => r.split(',').filter((_, i) => i !== 2).join(','))].join('\n');
  const { preview } = await apply(noNames([person('H1', 'H1-1', 'Sam', 'Rivera', { phone: '1.56E+10' }), person('H1', 'H1-2', 'Lee', 'Rivera'),
    person('H2', 'H2-1', 'Pat', 'Marlow'), person('H2', 'H2-2', 'Rory', 'Marlow')]));
  // A phone a spreadsheet turned into 1.56E+10 has lost its digits, so the saved one stays and a problem
  // line says why, in place of a change to it.
  assert.equal(preview.detailChanges.find((c) => c.id === 'H1'), undefined, 'nothing about H1 changes');
  assert.match(preview.problems.join(' '), /A phone number reads like 4\.47946E\+11.*: The Rivera family \(household H1\)\./);
  const h2 = preview.detailChanges.find((c) => c.id === 'H2');
  assert.deepEqual(h2.changes, ['name from “Pat, Rory and Kit Marlow” to “Pat and Rory Marlow”'], 'a name the site made follows its people, and the preview says so');
  const saved = await db().prepare("SELECT name, phone FROM households WHERE id = 'H1'").first();
  assert.equal(saved.name, 'The Rivera family', 'a name an earlier sheet gave stays');
  assert.equal(saved.phone, '+1 555 555 0100');
});

test('a household renamed by its id keeps a column the host added to the table', async () => {
  await site();
  await db().prepare('ALTER TABLE households ADD COLUMN song TEXT').run();
  await apply(sheet(person('001', 'P1', 'Ann'), person('001', 'P2', 'Bo')));
  await db().prepare("UPDATE households SET song = 'Hava Nagila' WHERE id = '001'").run();
  const { preview } = await apply(sheet(person('1', 'P1', 'Ann'), person('1', 'P2', 'Bo')));
  assert.equal(preview.householdRenames.length, 1);
  assert.equal((await db().prepare("SELECT song FROM households WHERE id = '1'").first()).song, 'Hava Nagila');
});

test('a shared-password reply with the email of an invited household is marked in the downloads', async () => {
  const open = events.find((e) => e.openRsvp);
  if (!open) return;
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Ann', 'Lee', { email: 'ann@example.com' })));
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Ann Lee', email: 'ANN@example.com', attending: 'yes', adults: '1', children: '0' })) f.set(k, v);
  assert.equal((await saveOpenReply(f)).created, true);
  const [o] = (await summary()).open;
  assert.equal(o.onList, 'Ann Lee');
  const eventCsv = await (await exportCsv({ params: { kind: open.slug } })).text();
  assert.match(eventCsv, /same email or phone as Ann Lee on the guest list/);
  const openCsv = await (await exportCsv({ params: { kind: 'open' } })).text();
  assert.match(openCsv.split('\r\n')[1], /,Ann Lee$/);
});

test('a shared-password reply sent as replies close isn’t saved', async () => {
  await site();
  await setSetting('rsvp_closed', '1');
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Pat Lee', email: 'pat@example.com', attending: 'yes', adults: '1' })) f.set(k, v);
  const r = await saveOpenReply(f);
  assert.equal(r.created, false);
  assert.equal(r.stale, 'closed');
  assert.equal(await count('SELECT COUNT(*) AS n FROM open_replies'), 0);
});

test('an import that stops partway logs its error without emails or quoted values', async () => {
  const DB = await site();
  assert.equal(scrubbed(new Error("UNIQUE failed near 'Ann Lee' for ann@example.com")), 'Error: UNIQUE failed near [value] for [email]');
  const logged = [];
  const was = console.error;
  console.error = (...args) => logged.push(args.map(String).join(' '));
  try {
    DB.failBatchWith = /INSERT INTO households/;
    const csv = sheet(person('H1', 'H1-1', 'Ann', 'Lee', { email: 'ann@example.com' }));
    const p = await importGuests(csv, origin, { preview: true });
    DB.failBatchWith = /INSERT INTO households/;
    const r = await importGuests(csv, origin, { expectPlan: p.plan });
    assert.match(r.problems[0], /stopped partway/);
  } finally {
    console.error = was;
  }
  assert.equal(logged.length, 1);
  assert.match(logged[0], /^Guest list import stopped partway Error: D1_ERROR/);
});

test('every CSV the site sends starts with a byte order mark, and the import reads one', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Zoë', 'O’Neil')));
  for (const kind of ['guest-list', 'households', slugs[0]]) {
    const bytes = new Uint8Array(await (await exportCsv({ params: { kind } })).arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], kind);
  }
  const download = await (await exportCsv({ params: { kind: 'guest-list' } })).text();
  const back = await importGuests(download, origin, { preview: true });
  assert.deepEqual(back.blockers, []);
  assert.equal(back.problems.some((x) => /columns aren’t used/.test(x)), false, 'the mark isn’t read as part of the first column’s name');
  assert.equal(back.renames.length, 0);
  const page = (await render()).html;
  assert.match(page, /href="data:text\/csv;charset=utf-8,%EF%BB%BFhousehold_id/);
  const csv = sheet(person('H2', 'H2-1', 'Bo'));
  const p = await importGuests(csv, origin, { preview: true });
  assert.match((await render({ action: 'apply', csv, plan: p.plan, token: 'bom' })).html, /href="data:text\/csv;charset=utf-8,%EF%BB%BFhousehold_id/);
});

test('old sign-in counts are cleaned up through an index on day, on a new database and an older one', async () => {
  const DB = await site();
  const plan = (sql) => DB.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => r.detail).join(' ');
  assert.match(plan("DELETE FROM attempts WHERE day < '2026-01-01'"), /attempts_day/);
  DB.sqlite.exec('DROP INDEX attempts_day');
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'false' };
  await ensureSchema();
  assert.match(plan("DELETE FROM attempts WHERE day < '2026-01-01'"), /attempts_day/);
});

test('the uninvited line names each household and whether it had replied', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Morgan', 'Hale'), person('H2', 'H2-1', 'Ann', 'Lee')));
  await replyNamed('H1', 'H1-1', () => 'no');
  const p = await importGuests(sheet(person('H1', 'H1-1', 'Morgan', 'Hale', { status: 'uninvited' }), person('H2', 'H2-1', 'Ann', 'Lee', { status: 'uninvited' })), origin, { preview: true });
  assert.deepEqual(p.closed, [{ id: 'H1', name: 'Morgan Hale', replied: true }, { id: 'H2', name: 'Ann Lee', replied: false }]);
  assert.ok(p.problems.includes('2 households are marked uninvited in this sheet, so their links will stop working: Morgan Hale (household H1, had replied), Ann Lee (household H2, no reply yet).'), p.problems.join('\n'));
});

test('a greeting drops a leading “The”, and a household the sheet gave no name is greeted with Welcome alone', async () => {
  assert.equal(greetingName('The Lee family'), 'Lee family');
  assert.equal(greetingName('The Park and Ellis families'), 'Park and Ellis families');
  assert.equal(greetingName('Pat Tester'), 'Pat Tester');
  await site();
  const p = await importGuests(sheet(family('H3', '', 4)), origin, { preview: true });
  assert.equal(p.addedNames[0], 'Household H3');
  assert.equal(greetingName('Household H3'), '');
});

test('the guest list page keeps to the screen width on a phone with large text', () => {
  const css = readFileSync(new URL('../src/pages/admin/guest-list.astro', import.meta.url), 'utf8');
  for (const cls of ['block', 'panel']) assert.match(css, new RegExp(`\\.${cls} \\{[^}]*grid-template-columns: minmax\\(0, 1fr\\)`), cls);
  assert.match(css, /\.table-wrap thead \{ display: block;/);
  assert.match(css, /\.file input \{ max-width: 100%; \}/);
});

test('a message alone on the guest list page takes focus, so a screen reader reads it', async () => {
  await site();
  const { html } = await render({ action: 'preview', csv: '' });
  assert.match(html, /<p class="message" role="status" id="page-message" tabindex="-1">Choose the CSV file or paste the sheet first\.<\/p>/);
  assert.match(readFileSync(new URL('../src/pages/admin/guest-list.astro', import.meta.url), 'utf8'), /'erase-check', 'person-check', 'page-message'\]\.map\(\(id\) => document\.getElementById\(id\)\)\.find\(Boolean\)\)\?\.focus\(\)/);
});
