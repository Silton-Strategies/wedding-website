// Guards for shared-password replies from one family, and for the edges of replying and importing around
// them. Relatives replying on one device, or with one home phone, each count, as the RSVP page promises,
// while a guest changing their own reply still counts once. A reply from a household the hosts removed is
// pointed out. A guest still sees their own reply once replies close, and a form sent after a sign-out
// comes back as plain text. A child is never named as the one who replied. An imported total row, a repeated
// header row and a household invited to nothing are caught in the preview. Runs on this site's own config
// with one public event open to replies (support/config-shapes.mjs). Each one fails if the problem comes back.
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import { holdClock, noonOn } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, setSetting, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests, removeHousehold, summary } = await import('../src/lib/admin.ts');
const { saveOpenReply, saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { markLatest } = await import('../src/lib/sheet.ts');
const { IN_PLACE } = await import('../src/lib/auth.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const later = Date.now() + 3600_000;
const guest = (i = 'sign-in-one') => ({ r: 'guest', v: 'x', i, exp: later });
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'email', 'status', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const person = (hid, pid, first, last, { age = 'adult', email = '', status = '', yes = true } = {}) => [hid, pid, first, last, age, email, status, ...slugs.map(() => (yes ? 'Y' : 'N'))].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
async function render(name, { session = null, path = '/', returnTo = path, method = 'GET', form, cookie } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.7', ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo } });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const cookiesFrom = (set, ...names) => names.map((n) => new RegExp(`(${n}=[^;]+)`).exec(set)?.[1]).filter(Boolean).join('; ');
const reply = (form) => render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form });
/** Which replies count, newest first, the way the Replies page reads them. */
const counting = (rows) => markLatest(rows.map((r) => ({ email: null, phone: null, sign_in: null, ...r })));

test('relatives replying on one device or with one home phone each count, and the host is told they share it', () => {
  const browser = counting([{ name: 'Sam Lee', email: 'sam.lee@example.com', sign_in: 's1' }, { name: 'Pat Lee', email: 'pat.lee@example.com', sign_in: 's1' }]);
  assert.deepEqual(browser.map((r) => r.latest), [1, 1]);
  assert.equal(browser[1].sharesWith?.reply.name, 'Sam Lee');
  assert.equal(browser[1].sharesWith?.by, 'browser');
  const phone = counting([{ name: 'Sam Lee', phone: '555-555-0100' }, { name: 'Pat Lee', phone: '(555) 555-0100' }]);
  assert.deepEqual(phone.map((r) => r.latest), [1, 1]);
  assert.equal(phone[1].sharesWith?.by, 'phone');
  // A parent giving their own email for a grandparent's reply, under the grandparent's name.
  const email = counting([{ name: 'Ruth Lee', email: 'pat.lee@example.com' }, { name: 'Pat Lee', email: 'PAT.LEE@example.com' }]);
  assert.deepEqual(email.map((r) => r.latest), [1, 1]);
  assert.equal(email[1].sharesWith?.by, 'email');
  // Initials name two people too.
  assert.deepEqual(counting([{ name: 'J Lee', phone: '555-555-0100' }, { name: 'K Lee', phone: '555-555-0100' }]).map((r) => r.latest), [1, 1]);
});

test('one guest changing their reply still counts once', () => {
  const once = (rows) => counting(rows).map((r) => r.latest);
  // The same email in another case, and a name grown to the whole group.
  assert.deepEqual(once([{ name: 'Pat and Sam Lee', email: 'PAT@example.com' }, { name: 'Pat Lee', email: 'pat@example.com' }]), [1, 0]);
  // The same phone written another way.
  assert.deepEqual(once([{ name: 'Pat Lee', phone: '+1 555 555 0100' }, { name: 'Pat Lee', phone: '555.555.0100' }]), [1, 0]);
  // A name written out in full with the same email, and an initial with the same phone.
  assert.deepEqual(once([{ name: 'Patricia Lee', email: 'pat@example.com' }, { name: 'Pat Lee', email: 'pat@example.com' }]), [1, 0]);
  assert.deepEqual(once([{ name: 'P Lee', phone: '555-555-0100' }, { name: 'Pat Lee', phone: '555-555-0100' }]), [1, 0]);
  // "Change this reply" with a new email, from the same browser under the same name.
  const changed = counting([{ name: 'Pat Lee', email: 'pat.work@example.com', sign_in: 's1' }, { name: 'Pat Lee', email: 'pat@example.com', sign_in: 's1' }]);
  assert.deepEqual(changed.map((r) => r.latest), [1, 0]);
  assert.equal(changed[1].replacedBy?.email, 'pat.work@example.com');
  assert.equal(changed[0].sharesWith, null);
});

test('a family replying from one browser is counted whole, and a guest’s own change from it still replaces their reply', async () => {
  await site();
  for (const form of [
    { attending: 'yes', name: 'Pat Lee', email: 'pat.lee@example.com', adults: '2' },
    { attending: 'yes', name: 'Sam Lee', email: 'sam.lee@example.com', adults: '3' },
  ]) assert.equal((await reply(form)).res.status, 303);
  let s = await summary();
  assert.equal(s.openCount.yesAdults, 2 + 3, 'Pat’s 2 still count beside Sam’s 3');
  assert.equal(s.open.filter((o) => o.latest).length, 2);
  // Pat opens "Change this reply" and gives a new email, then a new name and phone.
  assert.equal((await reply({ attending: 'yes', name: 'Pat Lee', email: 'pat.work@example.com', adults: '2' })).res.status, 303);
  assert.equal((await reply({ attending: 'yes', name: 'Patricia Lee', email: 'pat.work@example.com', phone: '555-555-0100', adults: '1' })).res.status, 303);
  s = await summary();
  assert.equal(s.openCount.yesAdults, 1 + 3);
  assert.deepEqual(s.open.filter((o) => o.latest).map((o) => o.name).sort(), ['Patricia Lee', 'Sam Lee']);
});

test('a reply from a household the hosts removed is pointed out on the Replies page', async () => {
  await site();
  await importGuests(sheet(person('HA', 'HA-1', 'Ann', 'Alpha', { email: 'ann.alpha@example.com' }), person('HB', 'HB-1', 'Bea', 'Beta', { email: 'bea@example.com' })), 'https://x.test');
  await removeHousehold('HA');
  const f = (fields) => { const form = new FormData(); for (const [k, v] of Object.entries(fields)) form.set(k, v); return form; };
  assert.equal((await saveOpenReply(f({ attending: 'yes', name: 'Ann Alpha', email: 'ANN.ALPHA@example.com', adults: '1' }))).created, true);
  assert.equal((await saveOpenReply(f({ attending: 'yes', name: 'Bea Beta', email: 'bea@example.com', adults: '1' }))).created, true);
  const { open } = await summary();
  const ann = open.find((o) => o.name === 'Ann Alpha');
  assert.equal(ann.onList, null);
  assert.equal(ann.offList, 'Ann Alpha');
  const bea = open.find((o) => o.name === 'Bea Beta');
  assert.equal(bea.onList, 'Bea Beta');
  assert.equal(bea.offList, null, 'a household still on the list is named only as on the list');
});

test('a household of children answered for by a parent never names a child as the one who replied', async () => {
  await site();
  await importGuests(sheet(person('HK', 'HK-1', 'Ada', 'Kay', { age: 'child', email: 'parent@example.com' }), person('HK', 'HK-2', 'Bo', 'Kay', { age: 'child' })), 'https://x.test');
  const h = await loadHousehold('HK');
  const form = new FormData();
  form.set('rev', h.household.rev ?? '');
  form.set('by', 'HK-1');
  for (const p of h.people) for (const slug of slugs) form.set(`a:${p.id}:${slug}`, 'yes');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, form)).missing, []);
  const csv = (await (await exportCsv({ params: { kind: 'households' } })).text()).replace(/^﻿/, '').split('\r\n');
  const at = csv[0].split(',').indexOf('changed_by');
  assert.ok(at > 0);
  assert.equal(csv[1].split(',')[at], '', 'changed_by stays blank, not Ada');
});

test('a shared-password guest still sees their own reply after replies close', async () => {
  await site();
  const sent = await reply({ attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '2' });
  assert.equal(sent.res.status, 303);
  const note = cookiesFrom(sent.set, '__Host-replied');
  assert.ok(note);
  await setSetting('rsvp_closed', '1');
  const page = text((await render('rsvp', { path: '/rsvp/', session: guest(), cookie: note })).html);
  assert.match(page, /Replies are closed now/);
  assert.match(page, /Your reply .*Name: Robin Example/);
  // A family or office browser may pass to someone else before the sign-in ends, so the contact shows only in part.
  assert.match(page, /Email: r…@example\.com/);
  assert.doesNotMatch(page, /robin@example\.com/);
  assert.doesNotMatch(page, /Change this reply/);
});

test('a form sent after a sign-out comes back as the words the guest typed, with nothing from the guest list', async () => {
  await site();
  await importGuests(sheet(person('H1', 'H1-1', 'Pat', 'Tester')), 'https://x.test');
  const form = { rev: 'old', by: 'H1-1', 'a:H1-1:x': 'yes', 'bring:H1-1:1': 'yes', 'plus:H1-1:1': 'Jo Guest', access: 'yes', access_detail: 'Pat has a nut allergy', note: 'We can bring the cake' };
  const door = await render('sign-in', { path: `/sign-in/?${IN_PLACE}`, returnTo: '/rsvp/', method: 'POST', form });
  assert.equal(door.res.status, 401);
  const page = text(door.html);
  assert.match(page, /You were signed out, so your reply wasn’t saved/);
  assert.match(page, /Here is what you typed/);
  assert.match(page, /A guest’s name: Jo Guest/);
  assert.match(page, /Dietary or accessibility need: Pat has a nut allergy/);
  assert.match(page, /Your note: We can bring the cake/);
  assert.doesNotMatch(page, /Pat Tester|H1-1/);
  // A shared-password form gives back its name and contact too.
  const open = text((await render('sign-in', { path: `/sign-in/?${IN_PLACE}`, returnTo: '/rsvp/', method: 'POST', form: { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '2' } })).html);
  assert.match(open, /Coming: Yes .*Adults: 2 .*Name: Robin Example .*Email: robin@example\.com/);
  // A plain visit to the door repeats nothing.
  assert.doesNotMatch(text((await render('sign-in', { path: `/sign-in/?${IN_PLACE}`, returnTo: '/' })).html), /Here is what you typed/);
});

test('an imported total row or a repeated header row stops the import, and a household invited to nothing is named', async () => {
  await site();
  const total = ['Total', '', 'Count:', '2', '', '', '', ...slugs.map(() => '1')].join(',');
  const again = header.replace('household_id', 'Household ID');
  const p = await importGuests(sheet(person('H1', 'H1-1', 'Pat', 'Tester'), again, person('H2', 'H2-1', 'Sam', 'Tester'), total), 'https://x.test', { preview: true });
  assert.ok(p.blockers.some((b) => /^Row 3 repeats the header row/.test(b)), p.blockers.join('\n'));
  assert.ok(p.blockers.some((b) => /^Row 5 looks like a total or a label, not a guest/.test(b)), p.blockers.join('\n'));
  // Without those rows it imports, and a household with N for every event is pointed out before it gets a link.
  const q = await importGuests(sheet(person('H1', 'H1-1', 'Pat', 'Tester'), person('H3', 'H3-1', 'Kim', 'Later', { yes: false }), person('H4', 'H4-1', 'Lou', 'Off', { yes: false, status: 'uninvited' })), 'https://x.test', { preview: true });
  assert.deepEqual(q.blockers, []);
  const warned = q.problems.find((x) => /invited to no event/.test(x));
  assert.ok(warned, q.problems.join('\n'));
  assert.match(warned, /This household is invited to no event, .*personal link .*: Kim Later \(H3\)\. If it isn’t invited yet, put uninvited in the status column/);
  assert.doesNotMatch(warned, /Pat|Lou/);
});

test('the thank-you and reply boxes break a long email or link instead of pushing a phone’s page sideways', () => {
  const page = readFileSync(new URL('../src/pages/rsvp.astro', import.meta.url), 'utf8');
  assert.match(page, /\.thanks \{[^}]*justify-items: safe center;/);
  assert.match(page, /\.saved-reply \{[^}]*justify-items: safe center;/);
  const wraps = /\n  ([^{\n]+)\{ overflow-wrap: anywhere;/.exec(page)?.[1] ?? '';
  for (const box of ['.thanks', '.saved-reply', '.summary', '.typed', '.error-list']) assert.ok(wraps.split(/,\s*/).map((x) => x.trim()).includes(box), box);
});
