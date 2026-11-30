// Guards for what a re-import changes without the host noticing: a note cleared with nobody asked again, a
// person who gains or loses an event, cells the site reads its own way, a note matched to the wrong person by
// first name, two people sharing a person_id, an Apply from an older tab, and the admin pages that show the
// result. Each runs the site's own code on the local stand-in for D1, and fails if the problem comes back.
import './support/astro-hooks.mjs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { theEvent } from './support/event-words.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold, getSetting, setSetting } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, summary, answererName, utcFromLocal } = await import('../src/lib/admin.ts');
const { toCsv, readSheet } = await import('../src/lib/sheet.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const titles = config.events.map((e) => e.title);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', 'email', ...slugs.map(col)].join(',');
const row = (hid, pid, first, last = 'Tester', { age = 'adult', plus = '0', size = '', kids = '', email = '', events = slugs.map(() => 'Y') } = {}) =>
  [hid, pid, first, last, age, plus, size, kids, email, ...events].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const one = async (sql, ...args) => ({ ...(await db().prepare(sql).bind(...args).first()) });
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

/** Saves a reply as `by`, yes for everyone unless `answer` says otherwise. */
async function reply(hid, by, extra = {}, answer = () => 'yes') {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', by);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) if (h.invitations.some((i) => i.person_id === p.id && i.event === s)) f.set(`a:${p.id}:${s}`, answer(p, s));
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  const r = await saveHouseholdReply(h.household, h.people, h.invitations, f);
  // The reply page keeps the answerer's id. Set here too, so these checks don't depend on which copy of it runs.
  await db().prepare('UPDATE households SET changed_by_id = ? WHERE id = ?').bind(by, hid).run();
  return r;
}

async function render(name, { method = 'GET', form, path = '/admin/' } = {}) {
  const init = { method, headers: {} };
  if (form) {
    init.body = new URLSearchParams(Object.entries(form));
    init.headers['content-type'] = 'application/x-www-form-urlencoded';
  }
  const res = await container.renderToResponse(await page(name), { request: new Request(`${origin}${path}`, init), locals: { session: admin, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}

test('a household whose note writer left is asked again, and the preview shows the text being cleared', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Jo', 'Rivera'), row('H1', 'H1-2', 'Lee', 'Rivera', { age: 'child' })), origin);
  await reply('H1', 'H1-1', { note: 'Arriving late', access: 'on', access_detail: 'Lee has a nut allergy' });
  const next = sheet(row('H1', 'H1-2', 'Lee', 'Rivera', { age: 'child' }), row('H2', 'H1-1', 'Jo', 'Rivera'));
  const preview = await importGuests(next, origin, { preview: true });
  assert.deepEqual(preview.clearedNotes, [{ id: 'H1', name: 'Lee Rivera', by: 'Jo Rivera', note: 'Arriving late', access: 'Lee has a nut allergy' }]);
  const shown = text((await render('admin/guest-list', { method: 'POST', form: { action: 'preview', csv: next }, path: '/admin/guest-list/' })).html);
  assert.match(shown, /Lee has a nut allergy/, 'the host can copy the accommodations before Apply');
  assert.match(shown, /asked to finish its reply again/);

  await importGuests(next, origin, { expectPlan: preview.plan });
  assert.deepEqual(await one("SELECT note, access_note, changed_by_id, needs_reconfirm FROM households WHERE id = 'H1'"),
    { note: null, access_note: null, changed_by_id: null, needs_reconfirm: 1 });
  const replies = text((await render('admin/index')).html);
  assert.match(replies, /asked again for its note and dietary or access needs/);
});

test('a household with nothing written is not asked again when its answerer leaves', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Jo'), row('H1', 'H1-2', 'Lee')), origin);
  await reply('H1', 'H1-1');
  const r = await importGuests(sheet(row('H1', 'H1-2', 'Lee')), origin);
  assert.deepEqual(r.clearedNotes, []);
  assert.equal((await one("SELECT needs_reconfirm FROM households WHERE id = 'H1'")).needs_reconfirm, null);
});

test('the note follows the answerer’s id: a Sr. and a Jr. with one first name, and a corrected spelling', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Sam', 'Lee'), row('H1', 'H1-2', 'Sam', 'Lee Jr', { age: 'child' }), row('H1', 'H1-3', 'Kit', 'Lee')), origin);
  await reply('H1', 'H1-1', { note: 'seat me apart from Kit', access: 'on', access_detail: 'needs a quiet seat' });
  const people = (await loadHousehold('H1')).people;
  assert.equal(answererName(await one("SELECT * FROM households WHERE id = 'H1'"), people), 'Sam Lee', 'two Sams are told apart by full name');
  // Sam senior moves out. Sam junior staying no longer keeps the note.
  const moved = await importGuests(sheet(row('H1', 'H1-2', 'Sam', 'Lee Jr', { age: 'child' }), row('H1', 'H1-3', 'Kit', 'Lee'), row('H9', 'H1-1', 'Sam', 'Lee')), origin);
  assert.deepEqual(moved.clearedNotes.map((c) => [c.id, c.by]), [['H1', 'Sam Lee']]);
  assert.equal((await one("SELECT note FROM households WHERE id = 'H1'")).note, null);
  assert.doesNotMatch(await (await exportCsv({ params: { kind: slugs[0] } })).text(), /quiet seat/);

  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Ann'), row('H1', 'H1-2', 'Bo')), origin);
  await reply('H1', 'H1-1', { access: 'on', access_detail: 'wheelchair space' });
  await importGuests(sheet(row('H1', 'H1-1', 'Anne'), row('H1', 'H1-2', 'Bo')), origin);
  // Bo leaves. Anne wrote the need and is still there under her old spelling's id.
  const r = await importGuests(sheet(row('H1', 'H1-1', 'Anne')), origin);
  assert.deepEqual(r.clearedNotes, []);
  assert.equal((await one("SELECT access_note FROM households WHERE id = 'H1'")).access_note, 'wheelchair space');
});

test('a reply saved before the answerer’s id was kept still falls back to the first name', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Ann'), row('H1', 'H1-2', 'Zed')), origin);
  await reply('H1', 'H1-1', { note: 'Ann’s note' });
  await db().prepare("UPDATE households SET changed_by_id = NULL WHERE id = 'H1'").run();
  const r = await importGuests(sheet(row('H1', 'H1-2', 'Zed')), origin, { preview: true });
  assert.deepEqual(r.clearedNotes.map((c) => c.by), ['Ann']);
});

test('the preview names who gains or loses an event, and marks who already answered it', { skip: slugs.length < 2 }, async () => {
  await site();
  const ev = (on) => slugs.map((_, i) => (i === 1 ? (on ? 'Y' : 'N') : 'Y'));
  await importGuests(sheet(row('H1', 'H1-1', 'Ann', 'Tester', { events: ev(true) }), row('H2', 'H2-1', 'Bo', 'Tester', { events: ev(false) })), origin);
  await reply('H1', 'H1-1');
  // One column sorted on its own swaps Ann's and Bo's answers for the second event. The totals stay the same.
  const swapped = sheet(row('H1', 'H1-1', 'Ann', 'Tester', { events: ev(false) }), row('H2', 'H2-1', 'Bo', 'Tester', { events: ev(true) }));
  const p = await importGuests(swapped, origin, { preview: true });
  const e = p.invited.find((x) => x.slug === slugs[1]);
  assert.equal(e.now, e.after);
  assert.deepEqual(p.eventChanges.map((c) => [c.name, c.slug, c.change, c.answered]), [['Ann Tester', slugs[1], 'loses', 'yes'], ['Bo Tester', slugs[1], 'gains', null]]);
  const shown = text((await render('admin/guest-list', { method: 'POST', form: { action: 'preview', csv: swapped }, path: '/admin/guest-list/' })).html);
  assert.ok(shown.includes(`No longer invited to ${theEvent(titles[1])}: Ann Tester (had said yes).`), shown);
  assert.ok(shown.includes(`Newly invited to ${theEvent(titles[1])}: Bo Tester.`));
});

test('cells the site doesn’t understand are named with how each was read', async () => {
  await site();
  const odd = sheet(
    row('H1', 'H1-1', 'Ann', 'Tester', { plus: 'yes', events: slugs.map((_, i) => (i === 0 ? 'maybe' : 'Y')) }),
    row('H1', 'H1-2', 'Bo', 'Tester', { plus: '5', age: 'toddler' }),
    row('H2', '', '', 'Okafor', { size: '4', kids: 'two' }),
  );
  const p = await importGuests(odd, origin, { preview: true });
  const all = p.problems.join('\n');
  assert.match(all, new RegExp(`Row 2 has “maybe” in ${col(slugs[0])}, read as not invited\\.`));
  assert.match(all, /Row 2 has “yes” in plus_ones_allowed, read as 0 guests\./);
  assert.match(all, /Row 3 has “5” in plus_ones_allowed, read as 3 guests, the most one person may bring\./);
  assert.match(all, /Row 3 has “toddler” in adult_or_child, read as an adult\./);
  assert.match(all, /Row 4 has “two” in children, read as 0 children\./);
  // Plain values say nothing.
  const clean = await importGuests(sheet(row('H1', 'H1-1', 'Ann', 'Tester', { plus: '2', age: 'Child', events: slugs.map(() => 'n') })), origin, { preview: true });
  assert.doesNotMatch(clean.problems.join('\n'), /doesn’t know/);
});

test('a person_id on two rows for two people stops the import before anyone’s answers move', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Ann')), origin);
  await reply('H1', 'H1-1', { note: 'vegan' });
  // A row copied for a new baby, with the person_id left as Ann's, sorted above hers.
  const r = await importGuests(sheet(row('H1', 'H1-1', 'Cy', 'Tester', { age: 'child' }), row('H1', 'H1-1', 'Ann')), origin);
  assert.equal(r.previewOnly, true);
  assert.equal(r.blockers.length, 1);
  assert.match(r.blockers[0], /both use the person_id H1-1, for Cy Tester in household H1 and for Ann Tester in household H1/);
  assert.equal((await one("SELECT first FROM people WHERE id = 'H1-1'")).first, 'Ann');
});

test('Apply from an older preview is refused when another import changed contacts, invitations or plus-ones', { skip: slugs.length < 2 }, async () => {
  await site();
  const base = sheet(row('H1', 'H1-1', 'Ann', 'Tester', { email: 'ann@example.com' }), row('H1', 'H1-2', 'Bo'));
  await importGuests(base, origin);
  const tabA = sheet(row('H1', 'H1-1', 'Ann', 'Tester', { email: 'ann@example.com' }), row('H1', 'H1-2', 'Bo'), row('H2', 'H2-1', 'Cy'));
  const preview = await importGuests(tabA, origin, { preview: true });
  // Tab B fixes Ann's email and moves the second event from Ann to Bo.
  const ev = (on) => slugs.map((_, i) => (i === 1 ? (on ? 'Y' : 'N') : 'Y'));
  await importGuests(sheet(row('H1', 'H1-1', 'Ann', 'Tester', { email: 'ann.t@example.com', events: ev(false) }), row('H1', 'H1-2', 'Bo', 'Tester', { events: ev(true) })), origin);
  const late = await importGuests(tabA, origin, { expectPlan: preview.plan });
  assert.equal(late.refused, 'changed');
  assert.equal((await one("SELECT email FROM households WHERE id = 'H1'")).email, 'ann.t@example.com');

  // A plus-one changed in the sheet changes the plan too.
  const plus = await importGuests(sheet(row('H1', 'H1-1', 'Ann', 'Tester', { plus: '1' })), origin, { preview: true });
  const none = await importGuests(sheet(row('H1', 'H1-1', 'Ann', 'Tester', { plus: '0' })), origin, { preview: true });
  assert.notEqual(plus.plan, none.plan);
});

test('a line break inside a quoted cell reads the same at preview and at Apply', async () => {
  await site();
  const lf = `household_id,person_id,household_name,first,last,${slugs.map(col).join(',')}\nH1,H1-1,"The Tester\nfamily",Ann,Tester,${slugs.map(() => 'Y').join(',')}\n`;
  const preview = await importGuests(lf, origin, { preview: true });
  // The preview's text box sends the sheet back with CRLF line breaks.
  const r = await importGuests(lf.replace(/\n/g, '\r\n'), origin, { expectPlan: preview.plan });
  assert.equal(r.refused, undefined);
});

test('a sheet whose ids a spreadsheet changed stops before most households start over', async () => {
  await site();
  const hids = ['1', '2', '3', '4'];
  await importGuests(sheet(...hids.map((h) => row(h, `${h}-1`, `P${h}`))), origin);
  const dated = sheet(...hids.map((h) => row(h, `${h}-Jan`, `P${h}`)));
  const r = await importGuests(dated, origin);
  assert.equal(r.previewOnly, true);
  assert.ok(r.blockers.some((b) => /4 of the 4 households .* would start over/.test(b)), r.blockers.join('\n'));
});

test('a family listed by size that gets smaller says so, and isn’t told to make a new link', async () => {
  await site();
  await importGuests(sheet(row('H3', '', '', 'Okafor', { size: '4', kids: '2' })), origin);
  const p = await importGuests(sheet(row('H3', '', '', 'Okafor', { size: '2', kids: '1' })), origin, { preview: true });
  assert.deepEqual(p.lostPeople, []);
  assert.deepEqual(p.shrunk, [{ id: 'H3', name: 'The Okafor family', from: 4, to: 2 }]);
  assert.equal(p.removed, 0);
});

test('a family listed by size with children counts its adults and children apart, on the Replies page and in the list', async () => {
  await site();
  await importGuests(sheet(row('H3', '', '', 'Okafor', { size: '4', kids: '2' }), row('H4', '', '', 'Lund', { size: '3' })), origin);
  for (const [hid, fields] of [['H3', { adults: '2', children: '1' }], ['H4', null]]) {
    const h = await loadHousehold(hid);
    const f = new FormData();
    f.set('rev', h.household.rev ?? '');
    for (const s of slugs) {
      if (fields) for (const [k, v] of Object.entries(fields)) f.set(`n:${s}:${k}`, v);
      else f.set(`n:${s}`, '2');
    }
    assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  }
  // The Okafors said 2 adults and 1 child. The Lunds have no children column, so they give one number.
  const c = (await summary()).counts[0];
  assert.deepEqual([c.yesAdults, c.yesKids, c.yesPlaces], [2, 1, 2]);
  const csv = (await (await exportCsv({ params: { kind: slugs[0] } })).text()).split('\r\n');
  const age = (last) => csv.filter((l) => l.startsWith(`${last},`)).map((l) => `${l.split(',')[3]}:${l.split(',')[4]}`);
  assert.deepEqual(age('Okafor'), ['adult:yes', 'adult:yes', 'child:yes', 'child:no']);
  assert.deepEqual(age('Lund'), [':yes', ':yes', ':no']);
  assert.match(text((await render('admin/index')).html), /2 adults, 1 child and 2 people from families listed by size/);
});

test('the Replies page shows each household’s note', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Ann')), origin);
  await reply('H1', 'H1-1', { note: 'We’ll arrive late, please save seats' });
  assert.match(text((await render('admin/index')).html), /We’ll arrive late, please save seats/);
});

test('many shared-password replies can be removed at once, after a check, and newer ones stay', async () => {
  await site();
  const add = (id, at) => db().prepare("INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES (?, ?, ?, 1, 20, ?)").bind(id, `Name ${id}`, `${id}@example.com`, at).run();
  await add('o1', '2027-04-01 12:00:00');
  for (let i = 2; i <= 6; i++) await add(`o${i}`, `2027-04-02 0${i}:00:00`);
  // Since 2027-04-01 at 9 PM in the event's time zone, which is 2027-04-02 at 2 AM UTC for the sample.
  const local = '2027-04-01T21:00';
  const since = utcFromLocal(local, config.timeZone);
  const check = await render('admin/index', { method: 'POST', form: { action: 'open-since-check', since: local } });
  const shown = text(check.html);
  const expected = ['o2', 'o3', 'o4', 'o5', 'o6'].filter((id) => `2027-04-02 0${id[1]}:00:00` >= since).length;
  assert.match(shown, new RegExp(`Remove ${expected} shared-password replies sent since`));
  assert.equal((await one('SELECT COUNT(*) AS n FROM open_replies')).n, 6, 'the check removes nothing');
  await add('o7', '2027-04-03 00:00:00');
  // One more arrives in the same second as the newest one shown. It wasn't shown, so it stays too.
  await add('o8', '2027-04-02 06:00:00');
  const ids = check.html.match(/name="ids" value="([^"]+)"/)[1];
  const done = await render('admin/index', { method: 'POST', form: { action: 'open-since', since: local, ids } });
  assert.equal(done.res.status, 302);
  const left = (await db().prepare('SELECT id FROM open_replies ORDER BY id').all()).results.map((r) => r.id);
  assert.ok(left.includes('o1') && left.includes('o7') && left.includes('o8'), left.join(','));
  assert.equal(left.length, 6 - expected + 2);
});

test('a time in the event’s time zone becomes the database’s UTC time, across a clock change', () => {
  assert.equal(utcFromLocal('2027-05-15T10:00', 'America/Chicago'), '2027-05-15 15:00:00');
  assert.equal(utcFromLocal('2026-03-04T10:00', 'America/Chicago'), '2026-03-04 16:00:00');
  assert.equal(utcFromLocal('2027-07-01T09:30', 'Europe/London'), '2027-07-01 08:30:00');
  assert.equal(utcFromLocal('not a time', 'America/Chicago'), null);
});

test('an old Settings tab saves only what it changed, so it can’t open replies a co-host closed', async () => {
  await site();
  const addressField = config.events.find((e) => e.privateAddress);
  // The tab was opened while replies were open. A co-host closes them before this tab is saved.
  await setSetting('rsvp_closed', '1');
  const form = { 'was:rsvp_closed': '' };
  if (addressField) Object.assign(form, { [`address:${addressField.slug}`]: '1 Elm Street', [`was:address:${addressField.slug}`]: '' });
  await render('admin/settings', { method: 'POST', form, path: '/admin/settings/' });
  assert.equal(await getSetting('rsvp_closed'), '1');
  if (addressField) assert.equal(await getSetting(`address:${addressField.slug}`), '1 Elm Street');
  // Ticking the box still closes replies, and unticking it opens them.
  await setSetting('rsvp_closed', null);
  await render('admin/settings', { method: 'POST', form: { rsvp_closed: 'on', 'was:rsvp_closed': '' }, path: '/admin/settings/' });
  assert.equal(await getSetting('rsvp_closed'), '1');
  await render('admin/settings', { method: 'POST', form: { 'was:rsvp_closed': '1' }, path: '/admin/settings/' });
  assert.equal(await getSetting('rsvp_closed'), null);
});

test('a phone number with a plus sign is kept as text in a download, like a formula, and imports without the mark', () => {
  const csv = toCsv([['phone', 'note'], ['+1 555-0102', '+SUM(A1)'], ['+44 (0)20 7946 0018', '=1+2']]);
  assert.equal(csv, "phone,note\r\n'+1 555-0102,'+SUM(A1)\r\n'+44 (0)20 7946 0018,'=1+2\r\n");
  assert.deepEqual(readSheet(csv).rows.map((r) => r.cells.phone), ['+1 555-0102', '+44 (0)20 7946 0018']);
});

test('after Apply and after New link, focus goes to the result, and the new link has a copy button', async () => {
  await site();
  await importGuests(sheet(row('H1', 'H1-1', 'Ann')), origin);
  const { html } = await render('admin/guest-list', { method: 'POST', form: { action: 'link', id: 'H1' }, path: '/admin/guest-list/' });
  assert.match(html, /id="single-link" tabindex="-1"/);
  assert.match(html, /data-copy="single-url"/);
  const next = sheet(row('H1', 'H1-1', 'Ann'), row('H2', 'H2-1', 'Bo'));
  const { plan } = await importGuests(next, origin, { preview: true });
  const applied = await render('admin/guest-list', { method: 'POST', form: { action: 'apply', csv: next, plan, token: 'once' }, path: '/admin/guest-list/' });
  assert.match(applied.html, /id="import-result" tabindex="-1"/);
  // The page's script focuses the first of these that the page shows.
  const source = readFileSync(new URL('../src/pages/admin/guest-list.astro', import.meta.url), 'utf8');
  assert.match(source, /\['import-preview', 'import-result', 'single-link', 'unopened-check', 'every-check', 'unopened-result', 'link-check', 'remove-check', 'erase-check', 'person-check', 'page-message'\]\.map\(\(id\) => document\.getElementById\(id\)\)\.find\(Boolean\)\)\?\.focus\(\)/);
});

test('a page of many new links puts them in one box to copy and leaves out the household list', async () => {
  await site();
  const many = sheet(...Array.from({ length: 30 }, (_, i) => row(`H${i}`, `H${i}-1`, `P${i}`)));
  const { plan } = await importGuests(many, origin, { preview: true });
  const { html } = await render('admin/guest-list', { method: 'POST', form: { action: 'apply', csv: many, plan, token: 'many' }, path: '/admin/guest-list/' });
  assert.match(html, /<textarea id="links-text" readonly/);
  assert.equal((html.match(/\/invitation\//g) ?? []).length >= 30, true);
  assert.doesNotMatch(html, /Households \(30\)/);
  assert.match(html, /Back to the guest list/);
});
