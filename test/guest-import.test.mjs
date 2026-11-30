// Guards for re-imports that change who is in a household, an Apply sent twice or after the list changed,
// the links an import makes, and the exports. Each runs the site's own code on the local stand-in for D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, newLink, newLinksForUnopened, deleteHousehold, summary } = await import('../src/lib/admin.ts');
const { householdName } = await import('../src/lib/sheet.ts');
const { sha256 } = await import('../src/lib/auth.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'email', 'status', ...slugs.map(col)].join(',');
const all = slugs.map(() => 'Y');
const person = (hid, pid, first, last = 'Tester', { plus = 0, email = '', status = '' } = {}) => [hid, pid, first, last, 'adult', plus, '', email, status, ...all].join(',');
const family = (hid, last, size) => [hid, '', '', last, 'adult', 0, size, '', '', ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const one = async (sql, ...args) => ({ ...(await db().prepare(sql).bind(...args).first()) });
/** Which household a personal link opens now, if any, the way the invitation page looks it up. */
const opens = async (code) => (await db().prepare("SELECT id FROM households WHERE code_hash = ? AND status = 'invited'").bind(await sha256(`link:${code}`)).first())?.id ?? null;
const codeOf = (url) => url.split('/invitation/')[1];

/** Saves a reply as `by`, with an answer for each listed person given by `answer(person)`. */
async function reply(hid, by, answer = () => 'yes', extra = {}) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', by);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, answer(p, s));
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}

test('a couple that splits: the one who moves out can lose the old link, and their note leaves with them', async () => {
  await site();
  const codes = {};
  let n = 0;
  const codeFor = (h) => (codes[h] = `code-${h}-${++n}`);
  await importGuests(sheet(person('H5', 'H5-1', 'Ann'), person('H5', 'H5-2', 'Zed')), origin, { codeFor });
  const shared = codes.H5;
  await reply('H5', 'H5-1', (p) => (p.first === 'Ann' ? 'yes' : 'no'), { note: 'please seat us apart', access: 'on', access_detail: 'needs a quiet seat' });
  assert.equal((await one("SELECT coming FROM households WHERE id = 'H5'")).coming, 1);

  const next = sheet(person('H5', 'H5-2', 'Zed'), person('H6', 'H5-1', 'Ann'));
  const preview = await importGuests(next, origin, { preview: true });
  assert.deepEqual(preview.lostPeople, [{ id: 'H5', name: 'Zed Tester', who: ['Ann Tester'], noteCleared: true }]);
  assert.deepEqual(preview.restarted, []);

  const done = await importGuests(next, origin, { codeFor, expectPlan: preview.plan, newLinksFor: ['H5'] });
  assert.equal(done.refused, undefined);
  assert.equal(await opens(shared), null, 'the link Ann holds no longer opens H5');
  assert.equal(await opens(codeOf(done.links.find((l) => l.id === 'H5').url)), 'H5');
  const h = await one("SELECT note, access_note, changed_by, coming FROM households WHERE id = 'H5'");
  assert.deepEqual(h, { note: null, access_note: null, changed_by: null, coming: 0 }, 'only Zed’s no is left');
  const csv = await (await exportCsv({ params: { kind: slugs[0] } })).text();
  assert.doesNotMatch(csv, /quiet seat/);
});

test('without a new link the household keeps its link, and the preview says who still has it', async () => {
  await site();
  await importGuests(sheet(person('H5', 'H5-1', 'Ann'), person('H5', 'H5-2', 'Zed')), origin, { codeFor: () => 'shared' });
  await reply('H5', 'H5-2', () => 'yes', { note: 'Zed’s own note' });
  const next = sheet(person('H5', 'H5-2', 'Zed'));
  const preview = await importGuests(next, origin, { preview: true });
  // Zed wrote the note and stays, so it stays.
  assert.deepEqual(preview.lostPeople, [{ id: 'H5', name: 'Zed Tester', who: ['Ann Tester'], noteCleared: false }]);
  await importGuests(next, origin, { expectPlan: preview.plan });
  assert.equal(await opens('shared'), 'H5');
  assert.equal((await one("SELECT note FROM households WHERE id = 'H5'")).note, 'Zed’s own note');
});

test('a person taken off earlier and added back alone starts the household over', async () => {
  await site();
  await importGuests(sheet(person('H5', 'H5-1', 'Ann'), person('H5', 'H5-2', 'Zed')), origin, { codeFor: () => 'old' });
  await importGuests(sheet(person('H5', 'H5-1', 'Ann')), origin);
  await reply('H5', 'H5-1', () => 'yes', { note: 'Ann’s note', access: 'on', access_detail: 'Ann needs a wheelchair space' });
  const next = sheet(person('H5', 'H5-2', 'Zed'));
  const preview = await importGuests(next, origin, { preview: true });
  assert.deepEqual(preview.restarted, [{ id: 'H5', name: 'Zed Tester' }]);
  await importGuests(next, origin, { codeFor: () => 'new' });
  assert.deepEqual(await one("SELECT coming, note, access_note, changed_by FROM households WHERE id = 'H5'"), { coming: null, note: null, access_note: null, changed_by: null });
  assert.equal(await opens('old'), null);
  assert.equal(await opens('new'), 'H5');
});

test('an Apply sent again, or after the list changed, writes nothing', async () => {
  await site();
  const csv = sheet(person('H1', 'H1-1', 'Ann'), person('H2', 'H2-1', 'Bo'));
  const preview = await importGuests(csv, origin, { preview: true });
  const first = await importGuests(csv, origin, { expectPlan: preview.plan, token: 't1', codeFor: (h) => `first-${h}` });
  assert.equal(first.links.length, 2);
  const again = await importGuests(csv, origin, { expectPlan: preview.plan, token: 't1', codeFor: (h) => `again-${h}` });
  assert.equal(again.refused, 'applied');
  assert.equal(again.previewOnly, true);
  assert.equal(await opens('first-H1'), 'H1');

  // Bo moves while a preview that only takes off Ann waits for Apply.
  const takeOff = sheet(person('H1', 'H1-2', 'Cy'), person('H2', 'H2-1', 'Bo'));
  const p2 = await importGuests(takeOff, origin, { preview: true });
  await importGuests(sheet(person('H2', 'H2-1', 'Bo'), person('H2', 'H1-1', 'Ann')), origin);
  const late = await importGuests(takeOff, origin, { expectPlan: p2.plan, token: 't2' });
  assert.equal(late.refused, 'changed');
  assert.equal((await one("SELECT COUNT(*) AS n FROM people WHERE id = 'H1-2'")).n, 0);
});

test('two imports at once never show a link that doesn’t work', async () => {
  await site();
  const rows = Array.from({ length: 30 }, (_, i) => person(`H${i}`, `H${i}-1`, `P${i}`));
  const csv = sheet(...rows);
  const [a, b] = await Promise.all([
    importGuests(csv, origin, { codeFor: (h) => `a-${h}` }),
    importGuests(csv, origin, { codeFor: (h) => `b-${h}` }),
  ]);
  const shown = [...a.links, ...b.links];
  assert.equal(shown.length, 30, 'each household is listed once in all');
  // The first to save keeps every link, and the other is told the list changed under it and shows none.
  const stopped = [a, b].filter((r) => /guest list changed while this import was saving/.test(r.problems?.[0] ?? ''));
  assert.equal(stopped.length, 1, JSON.stringify([a.problems, b.problems]));
  assert.equal(stopped[0].links.length, 0);
  for (const l of shown) assert.equal(await opens(codeOf(l.url)), l.id);
});

test('a New link made while an import runs isn’t undone by it', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin, { codeFor: () => 'old' });
  const d1 = globalThis.testEnv.DB;
  const batch = d1.batch.bind(d1);
  let first = true;
  d1.batch = async (stmts) => {
    const out = await batch(stmts);
    // Right after the import reads the list, the host presses New link in another tab.
    if (first) { first = false; d1.sqlite.prepare("UPDATE households SET code_hash = ? WHERE id = 'H1'").run(await sha256('link:pressed')); }
    return out;
  };
  await importGuests(sheet(person('H1', 'H1-1', 'Ann', 'Newname'), person('H2', 'H2-1', 'Bo')), origin);
  d1.batch = batch;
  assert.equal(await opens('pressed'), 'H1');
  assert.equal(await opens('old'), null);
});

test('new links for households that haven’t opened theirs, after a yes, and New link starts “opened” over', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H2', 'H2-1', 'Bo')), origin, { codeFor: (h) => `old-${h}` });
  await db().prepare("UPDATE households SET opened_at = datetime('now') WHERE id = 'H1'").run();
  const ask = await newLinksForUnopened(origin, { preview: true });
  assert.deepEqual(ask.households.map((h) => h.id), ['H2']);
  assert.equal(await opens('old-H2'), 'H2', 'asking changes nothing');
  const made = await newLinksForUnopened(origin);
  assert.deepEqual(made.links.map((l) => l.id), ['H2']);
  assert.equal(await opens('old-H2'), null);
  assert.equal(await opens(codeOf(made.links[0].url)), 'H2');
  assert.equal(await opens('old-H1'), 'H1');

  await newLink('H1', origin);
  assert.equal((await one("SELECT opened_at FROM households WHERE id = 'H1'")).opened_at, null);
});

test('a sheet without its email column keeps saved emails, and an unknown status doesn’t count as invited', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann', 'Tester', { email: 'ann@example.com' })), origin);
  const trimmed = ['household_id,person_id,first,last,' + slugs.map(col).join(','), ['H1', 'H1-1', 'Ann', 'Tester', ...all].join(',')].join('\n');
  const preview = await importGuests(trimmed, origin, { preview: true });
  assert.ok(preview.keptColumns.includes('email'));
  assert.match(preview.problems.join(' '), /no email, phone, group, adult_or_child, plus_ones_allowed column/);
  await importGuests(trimmed, origin);
  assert.equal((await one("SELECT email FROM households WHERE id = 'H1'")).email, 'ann@example.com');

  const odd = await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo', 'Tester', { status: 'declined' })), origin);
  assert.match(odd.problems.join(' '), /Row 3 has a status the site doesn’t know \(“declined”\)/);
  assert.equal((await one("SELECT status FROM people WHERE id = 'H1-2'")).status, 'uninvited');
});

test('the preview names households coming back, people added, and named people turned into places', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo'), person('H2', 'H2-1', 'Cy')), origin);
  await db().prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = 'H2'").run();
  const p = await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo'), person('H1', 'H1-3', 'Dot'), person('H2', 'H2-1', 'Cy')), origin, { preview: true });
  assert.deepEqual(p.comingBack, [{ id: 'H2', name: 'Cy Tester' }]);
  assert.deepEqual(p.addedPeople, [{ id: 'H1-3', name: 'Dot Tester', household: 'Ann, Bo and Dot Tester', earlier: [] }]);

  const counted = await importGuests(sheet(family('H1', 'Tester', 2), person('H2', 'H2-1', 'Cy')), origin, { preview: true });
  assert.deepEqual(counted.toCounted, [{ id: 'H1', names: ['Ann Tester', 'Bo Tester'] }]);
});

test('a household name reads naturally for mixed last names and for first names alone', () => {
  // Three or more people with different last names, or some with none, are named by their first names.
  assert.equal(householdName([{ first: 'Ann', last: 'Park' }, { first: 'Bo', last: 'Ellis' }, { first: 'Cy', last: 'Ellis' }], false), 'Ann, Bo and Cy');
  assert.equal(householdName([{ first: 'Ann', last: 'Park' }, { first: 'Bo', last: 'Ellis' }, { first: 'Cy', last: 'Kim' }], false), 'Ann, Bo and Cy');
  assert.equal(householdName([{ first: 'Ann' }, { first: 'Bo' }, { first: 'Cy' }], false), 'Ann, Bo and Cy');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo' }, { first: 'Cy' }], false), 'Ann, Bo and Cy');
  assert.equal(householdName([{ first: '', last: '' }], true, 'H3'), 'Household H3');
});

test('a guest someone brings counts only where that person said yes, and a household note shows once', async () => {
  if (slugs.length < 2) return;
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann', 'Tester', { plus: 1 }), person('H1', 'H1-2', 'Bo')), origin);
  // Ann says yes to the first event only, and brings a guest.
  await reply('H1', 'H1-1', (p, s) => (s === slugs[0] ? 'yes' : 'no'), { 'bring:H1-1:1': 'yes', 'plus:H1-1:1': 'Jo Park', access: 'on', access_detail: 'one nut allergy' });
  const s = await summary();
  const second = s.counts.find((c) => c.slug === slugs[1]);
  assert.equal(second.invited, 2, 'Jo isn’t invited to an event Ann said no to');
  assert.equal(second.no, 2);
  const firstCsv = await (await exportCsv({ params: { kind: slugs[0] } })).text();
  assert.equal(firstCsv.match(/one nut allergy/g).length, 1);
  assert.match(firstCsv.split('\r\n')[0], /household_dietary_or_access_needs \(once per household\)/);
  const secondCsv = await (await exportCsv({ params: { kind: slugs[1] } })).text();
  assert.doesNotMatch(secondCsv, /Jo/);
});

test('times in the households file are in the event’s time zone, and Erase removes one household for good', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Ann'), person('H2', 'H2-1', 'Bo')), origin);
  await db().prepare("UPDATE households SET opened_at = '2027-05-09 03:30:00' WHERE id = 'H1'").run();
  const csv = await (await exportCsv({ params: { kind: 'households' } })).text();
  assert.match(csv.split('\r\n')[0], new RegExp(`link_opened \\(${config.timeZone} time\\)`));
  const shown = new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date('2027-05-09T03:30:00Z'));
  assert.ok(csv.includes(shown), csv);

  await reply('H2', 'H2-1', () => 'yes', { note: 'please erase me' });
  await deleteHousehold('H2');
  assert.equal((await one("SELECT COUNT(*) AS n FROM households WHERE id = 'H2'")).n, 0);
  assert.equal((await one("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'H2-1'")).n, 0);
  assert.equal((await one("SELECT COUNT(*) AS n FROM people WHERE household_id = 'H1'")).n, 1);
});
