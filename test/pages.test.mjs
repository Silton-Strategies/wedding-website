// Guards for what the pages themselves show, rendered with Astro's own container: the lost-link page
// names nobody to a stranger, a form sent after a sign-in ended says it wasn't saved, a thank-you shows
// only after a real save, the demo's thank-you matches what was sent, a host opening a guest's link is
// warned first, and greetings and labels read naturally. Each one fails if the problem comes back.
import './support/astro-hooks.mjs';
import { noonOn } from './support/clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
import { DEMO_SKIP } from './support/sample-shape.mjs';
import { asHtml } from './support/event-words.mjs';
import { ADMIN, GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { greetingName, replyByPassed } = await import('../src/lib/rsvp.ts');
const { mapLinks } = await import('../src/lib/events.ts');
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ...env };
  await ensureSchema();
}

/** Renders a page as the middleware would hand it over: `session` is the visitor's sign-in, or null. */
async function render(name, { session = null, path = '/', returnTo = path, method = 'GET', form, cookie, params } = {}) {
  const init = { method, headers: cookie ? { cookie } : {} };
  if (form) init.body = new URLSearchParams(Object.entries(form));
  if (form) init.headers['content-type'] = 'application/x-www-form-urlencoded';
  const res = await container.renderToResponse(await page(name), {
    request: new Request(`https://x.test${path}`, init),
    locals: { session, returnTo },
    params,
  });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const guest = { r: 'guest', v: 'x', exp: Date.now() + 3600_000 };
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const household = (h) => ({ r: 'household', h, v: 'x', exp: Date.now() + 3600_000 });
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');

// Hosts who put their name on the door chose to show it to strangers, so only a site without it is checked.
test('the lost-link page names no person and no event to someone who isn’t signed in', { skip: !!config.showNameOnDoor && 'this site shows its name on the door' }, async () => {
  await site();
  const { html } = await render('lost-link', { path: '/lost-link/' });
  assert.ok(!html.includes(config.contact), 'shows the contact names');
  for (const e of config.events) assert.ok(!html.includes(asHtml(e.title)), `shows the event title "${e.title}"`);
  assert.match(html, /the people who invited you/);
  // The page's subject is its heading.
  assert.match(html, /<h1[^>]*>Help and contact<\/h1>/);

  // Once signed in, the names help.
  const signedIn = await render('lost-link', { path: '/lost-link/', session: guest });
  assert.ok(signedIn.html.includes(config.contact));
});

test('the admin sign-in page’s heading names it', async () => {
  await site({ ADMIN_PASSWORD: ADMIN });
  const { html } = await render('admin/sign-in', { path: '/admin/' });
  assert.match(html, /<h1[^>]*>Admin sign-in<\/h1>/);
});

test('a reply sent after the sign-in ended says it wasn’t saved, and never becomes a shared-password reply', async () => {
  await site();
  // A household's form, sent after the hosts made a new link: the middleware hands it to the door.
  const inPlace = '/sign-in/?shown-in-place';
  const { res, html } = await render('sign-in', { path: inPlace, returnTo: '/rsvp/', method: 'POST', form: { rev: 'abc', by: 'H1-1', note: 'See you there' } });
  assert.equal(res.status, 401);
  assert.match(text(html), /your reply wasn’t saved\. Open your personal link again to reply/);
  // Signing in with the shared password from here goes home, not to the shared-password form.
  assert.match(html, /name="to" value="\/"/);
  assert.equal(await db().prepare('SELECT COUNT(*) AS n FROM open_replies').first('n'), 0);

  // Any other form says the same without pointing to a personal link.
  const other = await render('sign-in', { path: inPlace, returnTo: '/rsvp/', method: 'POST', form: { attending: 'yes', name: 'Robin' } });
  assert.equal(other.res.status, 401);
  assert.match(text(other.html), /what you sent wasn’t saved/);
  assert.match(other.html, /name="to" value="\/rsvp\/"/);
});

test('a thank-you shows only right after a reply is really saved, not from the address alone', async () => {
  await site();
  for (const q of ['?thanks=yes', '?thanks=no']) {
    const { html } = await render('rsvp', { path: `/rsvp/${q}`, session: guest });
    assert.doesNotMatch(html, /Thank you/, q);
  }
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const crafted = await render('rsvp', { path: '/rsvp/?saved=1', session: household('H1') });
  assert.doesNotMatch(crafted.html, /Thank you/);
  assert.match(crafted.html, /id="rsvp-form"/);

  // A real save sets a short-lived flag on the way to the thank-you, and only that shows it.
  const h = await loadHousehold('H1');
  const form = { by: 'H1-1', rev: h.household.rev ?? '' };
  for (const s of slugs) form[`a:H1-1:${s}`] = 'yes';
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', form, session: household('H1') });
  assert.equal(sent.res.status, 303);
  // The container leaves cookies on the response for the server to send, as the Worker does.
  const set = [...(Reflect.get(sent.res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  const flag = /(__Host-saved=[^;]+)/.exec(set)?.[1];
  assert.ok(flag, 'the save sets the thank-you flag');
  const thanks = await render('rsvp', { path: '/rsvp/?saved=1', session: household('H1'), cookie: flag });
  assert.match(thanks.html, /Thank you/);
  // Focus moves into the thank-you block, so its first words say the reply was saved.
  assert.match(thanks.html, /id="thanks" tabindex="-1">\s*(?:<!--.*?-->\s*)?<p[^>]*>We have your reply\.<\/p>/);

  // The shared-password thank-you needs the flag too, made for the same sign-in (shared-device-replies.test.mjs).
  const signIn = { ...guest, i: 'sign-in-one' };
  const openThanks = await render('rsvp', { path: '/rsvp/?thanks=yes', session: signIn, cookie: `__Host-saved=${encodeURIComponent('yes|sign-in-one')}` });
  assert.match(openThanks.html, /Thank you/);
  const otherSignIn = await render('rsvp', { path: '/rsvp/?thanks=yes', session: { ...guest, i: 'sign-in-two' }, cookie: `__Host-saved=${encodeURIComponent('yes|sign-in-one')}` });
  assert.doesNotMatch(otherSignIn.html, /Thank you/);
});

test('the demo’s thank-you says what the visitor just sent, though nothing is saved', { skip: DEMO_SKIP }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  const ids = (await db().prepare("SELECT h.id, COUNT(p.id) AS n FROM households h JOIN people p ON p.household_id = h.id AND p.plus_one_of IS NULL WHERE h.headcount IS NULL GROUP BY h.id HAVING n = 1").all()).results;
  assert.ok(ids.length, 'the demo has a guest answering for themselves');
  const id = ids[0].id;
  const h = await loadHousehold(id);
  const me = h.people.find((p) => !p.plus_one_of);
  const form = { by: me.id, rev: h.household.rev ?? '' };
  const mine = config.events.filter((e) => h.invitations.some((i) => i.person_id === me.id && i.event === e.slug));
  for (const e of mine) form[`a:${me.id}:${e.slug}`] = 'no';
  const { html } = await render('rsvp', { path: '/rsvp/', method: 'POST', form, session: household(id) });
  assert.match(html, /Thank you/);
  assert.doesNotMatch(text(html), /You’re coming/);
  assert.match(text(html), /We’re sorry you can’t make it/);
  assert.match(text(html), /nothing was saved/);
});

test('a host who opens a guest’s link is warned first, and the link isn’t marked opened', async () => {
  await site();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const code = 'test-code-made-up';
  const { sha256 } = await import('../src/lib/auth.ts');
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await sha256(`link:${code}`), 'H1').run();
  const shown = await render('invitation/[code]', { path: `/invitation/${code}/`, session: admin, params: { code } });
  assert.match(text(shown.html), /You’re signed in as the host\. Opening this invitation signs you out of the admin pages/);
  const opened = await render('invitation/[code]', { path: `/invitation/${code}/`, method: 'POST', form: {}, session: admin, params: { code } });
  assert.equal(opened.res.status, 302);
  assert.equal(await db().prepare('SELECT opened_at FROM households WHERE id = ?').bind('H1').first('opened_at'), null);

  // A guest's own tap still marks it opened.
  await render('invitation/[code]', { path: `/invitation/${code}/`, method: 'POST', form: {}, params: { code } });
  assert.notEqual(await db().prepare('SELECT opened_at FROM households WHERE id = ?').bind('H1').first('opened_at'), null);
});

test('a map search for a private address uses only the address, not a label like “At our home”', () => {
  const home = { slug: 'home', title: 'Dinner', place: 'At our home', privateAddress: true, address: ['12 Example Lane', 'Quillmere'] };
  const query = (link) => new URL(link).searchParams.get(link.includes('google') ? 'query' : 'q');
  const links = mapLinks(home);
  assert.equal(query(links.google), '12 Example Lane, Quillmere');
  assert.equal(query(links.apple), '12 Example Lane, Quillmere');
  // A venue's name still helps a map find a public place.
  const hall = { slug: 'hall', title: 'Party', place: 'The Example Hall', address: ['1 Main St'] };
  assert.equal(query(mapLinks(hall).google), 'The Example Hall, 1 Main St');
});

test('a household name reads naturally after “Welcome,”', () => {
  assert.equal(greetingName('The Lee family'), 'Lee family');
  assert.equal(greetingName('the Park and Ellis families'), 'Park and Ellis families');
  assert.equal(greetingName('Lee family'), 'Lee family');
  assert.equal(greetingName('Ana, Ben and Cleo Rivera'), 'Ana, Ben and Cleo Rivera');
  assert.equal(greetingName('Pat Tester'), 'Pat Tester');
});

test('the home page greets a big household by its name, without a capital “The” mid-sentence', async () => {
  await site();
  const rows = ['A', 'B', 'C'].map((f, i) => ['H1', `H1-${i + 1}`, 'The Lee family', f, 'Lee', 'adult', 0, ...slugs.map(() => 'Y')].join(','));
  await importGuests([header, ...rows].join('\n'), 'https://x.test');
  const { html } = await render('index', { session: household('H1') });
  assert.match(html, /Welcome, (?:<bdi[^>]*>)?Lee family/);
  assert.doesNotMatch(html, /Welcome, (?:<bdi[^>]*>)?the /i);
});

test('once the reply-by date has passed, guests are still welcome to reply', () => {
  const day = (d) => new Date(`${d}T18:00:00Z`).getTime();
  assert.equal(replyByPassed(day(config.rsvpBy)), false);
  const after = new Date(day(config.rsvpBy) + 2 * 86400_000).getTime();
  assert.equal(replyByPassed(after), true);
});

// The shared-password form only renders for a site with an open-RSVP event, which not every sample has.
