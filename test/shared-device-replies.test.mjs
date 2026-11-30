// Guards for replies on a device more than one person uses, and for a reply sent twice. A shared-password
// guest's dietary or accessibility need and note never reach the next person on the same computer, their
// email and phone show there only in part, a double tap on Send ends on the thank-you page, a household
// told its reply changed sees which answers differ, a household invited to nothing isn't thanked, and a
// household whose link ended is told why. Runs on this site's own config with one public event open to
// replies (support/config-shapes.mjs). Each one fails if the problem it guards against comes back.
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { holdClock, noonOn } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, loadHousehold, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveHouseholdReply, householdAnswered } = await import('../src/lib/rsvp.ts');
const { oneGuestsName } = await import('../src/lib/sheet.ts');
const auth = await import('../src/lib/auth.ts');
const { POST: signOut } = await import('../src/pages/sign-out.ts');

holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const notes = Boolean(config.rsvp?.noteLabel);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const later = Date.now() + 3600_000;
const guest = (i) => ({ r: 'guest', v: 'x', i, exp: later });
const household = (h) => ({ r: 'household', h, v: 'x', exp: later });

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
async function render(name, { session = null, path = '/', method = 'GET', form, cookie } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.7', ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(form); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path } });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const cookiesFrom = (set, ...names) => names.map((n) => new RegExp(`(${n}=[^;]+)`).exec(set)?.[1]).filter(Boolean).join('; ');
const NEED = 'A made-up nut allergy';
const NOTE = 'A made-up private note';
const sharedForm = () => ({ attending: 'yes', name: 'Pat Example', email: 'pat@example.com', phone: '', adults: '1', ...(config.rsvp?.askChildren ? { children: '0' } : {}), access: 'yes', access_detail: NEED, ...(notes ? { note: NOTE } : {}) });

test('the next person to sign in on a shared device is never shown the last guest’s thank-you', async () => {
  await site();
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: sharedForm() });
  assert.equal(sent.res.status, 303);
  const notes3 = cookiesFrom(sent.set, '__Host-saved', '__Host-sent', '__Host-replied');
  // The same browser, signed out and signed in again by someone else within the five minutes.
  const next = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest('sign-in-two'), cookie: notes3 })).html);
  assert.doesNotMatch(next, /Thank you|We have your reply/);
  assert.ok(!next.includes(NEED) && !next.includes(NOTE));
  // The guest who sent it still gets their thank-you, with the shared-device reminder.
  const own = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest('sign-in-one'), cookie: notes3 })).html);
  assert.match(own, /We have your reply/);
  assert.ok(own.includes(NEED));
  assert.match(own, /On a shared device, sign out when you’re done\./);
});

test('signing out deletes every note a reply left in the browser', async () => {
  const deleted = [];
  const cookies = { get: () => undefined, set: () => {}, delete: (name) => deleted.push(name) };
  const res = signOut({ cookies, url: new URL('https://x.test/sign-out/') });
  assert.equal(res.status, 302);
  for (const name of ['__Host-site', '__Host-saved', '__Host-sent', '__Host-replied']) assert.ok(deleted.includes(name), name);
});

test('a shared-password guest who comes back sees their need and note only said to be saved, and Keep carries them', async () => {
  await site();
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: sharedForm() });
  const note = cookiesFrom(sent.set, '__Host-replied');
  const back = await render('rsvp', { path: '/rsvp/', session: guest('sign-in-one'), cookie: note });
  assert.ok(!back.html.includes(NEED) && !back.html.includes(NOTE));
  assert.match(text(back.html), /Dietary or accessibility need: saved/);
  assert.match(text(back.html), /On a shared device, sign out when you’re done\./);

  const change = await render('rsvp', { path: '/rsvp/?change=1', session: guest('sign-in-one'), cookie: note });
  assert.ok(!change.html.includes(NEED) && !change.html.includes(NOTE));
  assert.match(change.html, /name="keep" value="yes" checked/);

  // Sent again with Keep ticked and the boxes left empty, the newer reply keeps both, and its thank-you
  // only says so.
  const again = { ...sharedForm(), adults: '2', access: '', access_detail: '', note: '', keep: 'yes' };
  const resent = await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: again });
  assert.equal(resent.res.status, 303);
  const rows = globalThis.testEnv.DB.sqlite.prepare('SELECT adults, access_note, note FROM open_replies ORDER BY created_at DESC, rowid DESC').all();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].adults, 2);
  assert.equal(rows[0].access_note, NEED);
  if (notes) assert.equal(rows[0].note, NOTE);
  const thanks = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest('sign-in-one'), cookie: cookiesFrom(resent.set, '__Host-saved', '__Host-sent') })).html);
  assert.ok(!thanks.includes(NEED) && !thanks.includes(NOTE));
  assert.match(thanks, /We have your group’s dietary or accessibility need/);

  // Unticked, they go.
  const dropped = { ...sharedForm(), access: '', access_detail: '', note: '' };
  await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: dropped });
  const last = globalThis.testEnv.DB.sqlite.prepare('SELECT access_note, note FROM open_replies ORDER BY created_at DESC, rowid DESC').get();
  assert.equal(last.access_note, null);
  assert.equal(last.note, null);
});

async function family() {
  await site();
  await importGuests([header,
    row('H1', 'H1-1', 'The Example family', 'Ada', 'Example', 'adult', 0, '', '', ...slugs.map(() => 'Y')),
    row('H1', 'H1-2', 'The Example family', 'Ben', 'Example', 'adult', 0, '', '', ...slugs.map(() => 'Y'))].join('\n'), 'https://x.test');
}
const answers = (by, ben = 'yes') => [['by', by], ...slugs.flatMap((s) => [[`a:H1-1:${s}`, 'yes'], [`a:H1-2:${s}`, ben]])];

test('the same household form sent twice, as a double tap does, ends on the thank-you page', async () => {
  await family();
  const rev = (await loadHousehold('H1')).household.rev ?? '';
  const form = [['rev', rev], ...answers('H1-1')];
  const first = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form });
  assert.equal(first.res.status, 303);
  const second = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form });
  assert.equal(second.res.status, 303);
  assert.equal(second.res.headers.get('Location'), '/rsvp/?saved=1');
  // Both sent at the same moment: the second read the household before the first was saved.
  await family();
  const before = await loadHousehold('H1');
  const f = new FormData();
  for (const [k, v] of [['rev', before.household.rev ?? ''], ...answers('H1-1')]) f.set(k, v);
  assert.deepEqual((await saveHouseholdReply(before.household, before.people, before.invitations, f, { replies: before.replies })).missing, []);
  const late = await saveHouseholdReply(before.household, before.people, before.invitations, f, { replies: before.replies, mayWrite: async () => true });
  assert.equal(late.stale, undefined);
  assert.equal(late.unchanged, true);
  // A real change from someone else is still refused.
  f.set(`a:H1-2:${slugs[0]}`, 'no');
  assert.equal((await saveHouseholdReply(before.household, before.people, before.invitations, f, { replies: before.replies })).stale, 'changed');
});

test('both reply forms keep Send from going twice', () => {
  const page = readFileSync(new URL('../src/pages/rsvp.astro', import.meta.url), 'utf8');
  assert.equal(page.match(/<form method="post"[^>]*data-once=/g)?.length, 2);
  assert.match(page, /querySelectorAll\('form\[data-once\]'\)/);
});

test('a household told its reply changed sees which of its answers differ from the reply saved now', async () => {
  await family();
  const opened = (await loadHousehold('H1')).household.rev ?? '';
  // Ben says he can't make the first event, from another phone.
  const ben = [['rev', opened], ...answers('H1-2').map(([k, v]) => [k, k === `a:H1-2:${slugs[0]}` ? 'no' : v])];
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: ben })).res.status, 303);
  // Ada's tab was opened before, and still says yes for Ben.
  const ada = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: [['rev', opened], ...answers('H1-1')] });
  assert.equal(ada.res.status, 409);
  const page = text(ada.html);
  assert.match(page, /These differ from the reply above: Ben for /);
  assert.match(page, /The reply we have now says No\./);
});

test('a household invited to no event yet is never thanked for a reply it didn’t send', async () => {
  await site();
  await importGuests([header, row('H9', 'H9-1', 'The Delta family', 'Dee', 'Delta', 'adult', 0, '', '', ...slugs.map(() => 'N'))].join('\n'), 'https://x.test');
  const h = await loadHousehold('H9');
  assert.equal(householdAnswered({ ...h, events: [] }), false);
  const home = text((await render('index', { session: household('H9') })).html);
  assert.doesNotMatch(home, /Thank you for your reply/);
  assert.match(home, /There’s nothing to reply to yet/);
  const rsvp = await render('rsvp', { path: '/rsvp/', session: household('H9') });
  assert.match(text(rsvp.html), /There’s nothing to reply to yet/);
  assert.doesNotMatch(rsvp.html, /id="rsvp-form"|can’t make it/);
  const posted = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H9'), form: [['rev', h.household.rev ?? ''], ['by', 'H9-1']] });
  assert.notEqual(posted.res.status, 303);
  assert.equal((await loadHousehold('H9')).household.coming, null);
});

test('a household whose link was replaced is told why at the door, and a stranger is told nothing', async () => {
  await site();
  const hash = await auth.sha256('link:made-up-code-door-0001');
  await db().prepare("INSERT INTO households (id, name, code_hash, status) VALUES ('h-door', 'Household', ?, 'invited')").bind(hash).run();
  const kept = new Map();
  await auth.startSession({ set: (n, v) => kept.set(n, v) }, new URL('https://x.test/'), 'household', 'h-door', hash);
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await auth.sha256('link:made-up-code-door-0002'), 'h-door').run();
  const door = (cookie) => render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, cookie });
  const told = text((await door(`__Host-site=${kept.get('__Host-site')}`)).html);
  assert.match(told, /Your personal link no longer opens the site, so you were signed out/);
  const stranger = text((await door()).html);
  assert.doesNotMatch(stranger, /personal link no longer opens/);
});

test('a parent and a child of the same name replying from one phone are two guests', () => {
  assert.equal(oneGuestsName('Sam Lee', 'Sam Lee Jr.'), false);
  assert.equal(oneGuestsName('Sam Lee Jr', 'Sam Lee Junior'), true);
  assert.equal(oneGuestsName('Pat Lee', 'Patricia Lee'), true);
  assert.equal(oneGuestsName('Pat Lee', 'Pat and Sam Lee'), true);
});

test('an open question keeps its bar in high contrast mode, and a real site loads no demo styles', () => {
  const field = readFileSync(new URL('../src/components/Field.astro', import.meta.url), 'utf8');
  assert.match(field, /@media \(forced-colors: active\) \{ \.field:global\(\.field--missing\) \{ border-left:/);
  const banner = readFileSync(new URL('../src/components/DemoBanner.astro', import.meta.url), 'utf8');
  // A plain <style> in a component is bundled into every page that uses it, banner shown or not.
  assert.doesNotMatch(banner, /<style>/);
  assert.match(banner, /\{on && \([\s\S]*<style is:inline>/);
});

test('a shared-password reply shown again names only part of the email and phone', async () => {
  const { partEmail, partPhone } = await import('../src/lib/rsvp.ts');
  assert.equal(partEmail('pat.lee@example.com'), 'p…@example.com');
  assert.equal(partPhone('(555) 555-0100'), 'ending in 0100');
  assert.equal(partPhone('+44 20 7946 0018'), 'ending in 0018');
  assert.equal(partPhone('12'), 'saved');
});
