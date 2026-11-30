// Guards for replies sent with the shared guest password. A kit's own sample may have no event that takes
// them, so these run on this site's own config with one public event open to replies
// (support/config-shapes.mjs), keeping the site's own events and RSVP choices, like a missing note box or
// no question about children. Each one fails if the problem it guards against comes back.
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import { holdClock, noonOn } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { literal } from './support/event-words.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, setSetting, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveOpenReply, saveHouseholdReply, MAX } = await import('../src/lib/rsvp.ts');
const { site: siteConfig } = await import('../src/lib/config.ts');
const { CONTACT_KEY } = await import('../src/lib/contact.ts');
const { resolveBucket } = await import('../src/lib/auth.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

// The caps count by ten-minute block and by day, so the clock holds still through every test here (support/clock.mjs).
holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const openEvent = config.events.find((e) => e.public && e.openRsvp);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
// A host can leave out the note box and the question about children.
const notes = Boolean(config.rsvp?.noteLabel);
const askChildren = Boolean(config.rsvp?.askChildren);

const later = Date.now() + 3600_000;
const guest = (i = 'sign-in-one') => ({ r: 'guest', v: 'x', i, exp: later });
const admin = { r: 'admin', v: 'x', exp: later };

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
const sqlite = () => globalThis.testEnv.DB.sqlite;
const count = (sql, ...args) => sqlite().prepare(sql).get(...args)?.n ?? 0;

async function render(name, { session = null, path = '/', method = 'GET', form, cookie } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.7', ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path } });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const cookiesFrom = (set, ...names) => names.map((n) => new RegExp(`(${n}=[^;]+)`).exec(set)?.[1]).filter(Boolean).join('; ');
const formData = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

test('the shared password takes replies for one public event in this test config', () => {
  assert.ok(openEvent, 'support/config-shapes.mjs opened an event to shared-password replies');
});

test('a shared-password form sent with questions still open writes nothing to the counts', async () => {
  await site();
  const counts = () => count("SELECT COUNT(*) AS n FROM attempts WHERE bucket LIKE 'open-rsvp%'");
  for (let n = 0; n < 5; n++) {
    const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', email: 'robin@example.com', adults: '1' } });
    assert.equal(sent.res.status, 400);
  }
  assert.equal(counts(), 0, 'an incomplete form never touched the caps');
  const done = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '1' } });
  assert.equal(done.res.status, 303);
  assert.ok(counts() > 0, 'a complete reply is counted');
});

test('the thank-you after a shared-password reply repeats how many are coming, the need and the note', async () => {
  await site();
  // Without the question about children, the form has one box for everyone coming.
  const party = askChildren ? { adults: '2', children: '1' } : { adults: '3' };
  // Without the note box, the form sends no note.
  const form = { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', ...party, access: 'yes', access_detail: 'One of us uses a wheelchair', ...(notes ? { note: 'Looking forward to it' } : {}) };
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form });
  assert.equal(sent.res.headers.get('Location'), '/rsvp/?thanks=yes');
  const thanks = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest(), cookie: cookiesFrom(sent.set, '__Host-saved', '__Host-sent') })).html);
  const people = askChildren ? '2 adults and 1 child' : '3 people';
  assert.match(thanks, new RegExp(`${literal(openEvent.title)}: ${people} coming`));
  assert.match(thanks, /Your group’s dietary or accessibility need: One of us uses a wheelchair/);
  if (notes) assert.match(thanks, /Your note: Looking forward to it/);

  // A box checked with nothing typed reads back as checked.
  const flag = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { ...form, adults: '1', children: '0', access_detail: '', note: '', email: 'sam@example.com' } });
  const flagged = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest(), cookie: cookiesFrom(flag.set, '__Host-saved', '__Host-sent') })).html);
  assert.match(flagged, /Your dietary or accessibility need: checked, with no details/);
  assert.doesNotMatch(flagged, /ticked/);
});

test('every text box on the shared-password form takes no more than the server keeps', async () => {
  await site();
  const { html } = await render('rsvp', { path: '/rsvp/', session: guest() });
  const limit = (name) => Number(new RegExp(`name="${name}"[^>]*maxlength="(\\d+)"|maxlength="(\\d+)"[^>]*name="${name}"`).exec(html)?.slice(1).find(Boolean));
  assert.equal(limit('name'), MAX.name);
  assert.equal(limit('email'), MAX.email);
  assert.equal(limit('phone'), MAX.phone);
  if (notes) assert.equal(limit('note'), MAX.text);
  else assert.doesNotMatch(html, /name="note"/, 'the hosts left out the note box');
});

test('a wrong email on the shared-password form gets its own message at the email box', async () => {
  await site();
  const shared = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Robin', email: 'robin@', adults: '1' } });
  assert.match(shared.html, /id="f-email-error"[^>]*>Enter a full email address/);
  assert.match(shared.html, /aria-describedby="f-email-error"/);
  assert.doesNotMatch(shared.html, /aria-describedby="form-error"/);
});

test('removing one shared-password reply on the Replies page gives its room under the caps back', async () => {
  await site();
  const room = () => count("SELECT SUM(count) AS n FROM attempts WHERE bucket LIKE 'open-rsvp:all%'");
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '1' } });
  assert.equal(sent.res.status, 303);
  const used = room();
  assert.ok(used > 0);
  const { id } = sqlite().prepare('SELECT id FROM open_replies').get();
  const removed = await render('admin/index', { path: '/admin/', method: 'POST', session: admin, form: { open_id: id } });
  assert.equal(removed.res.status, 302);
  assert.equal(count('SELECT COUNT(*) AS n FROM open_replies'), 0);
  assert.ok(room() < used, 'the cap across everyone has room again');
});

test('a shared-password reply refused by the day’s cap across everyone says to try tomorrow, not in a few minutes', async () => {
  const send = { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '1' };
  const sql = (q, ...a) => sqlite().prepare(q).run(...a);
  const now = new Date(Date.now());
  await site();
  // Reply counts are keyed to the guest password, so the test asks for the current key.
  sql('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, ?)', await resolveBucket('open-rsvp:all'), now.toISOString().slice(0, 10), 100000);
  await setSetting(CONTACT_KEY, 'dana@example.com');
  const day = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: send });
  assert.equal(day.res.status, 429);
  assert.match(text(day.html), new RegExp(`We’ve had more replies today than we expected, so this one wasn’t saved\\. Please try again tomorrow, or get in touch with ${literal(config.contact)} at dana@example\\.com ?\\.`));
  assert.doesNotMatch(text(day.html), /few minutes/);

  // The ten-minute cap keeps its own wording, and without a saved contact it says "us".
  await site();
  const block = new Date(now);
  block.setUTCMinutes(Math.floor(block.getUTCMinutes() / 10) * 10, 0, 0);
  sql('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, ?)', await resolveBucket('open-rsvp:all'), block.toISOString().slice(0, 16), 100000);
  const soon = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: send });
  assert.equal(soon.res.status, 429);
  assert.match(text(soon.html), /in the last few minutes, more than we expected, so this one wasn’t saved\. Please try again in a few minutes, or get in touch with us\./);
});

test('a shared-password reply sent just as replies closed says it wasn’t saved, never thank you', async () => {
  await site();
  // The hosts close replies between the page's own check and the save, as when a co-host ticks the box mid-form.
  const DB = globalThis.testEnv.DB;
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => {
    if (/INSERT INTO open_replies/.test(sql)) DB.sqlite.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('rsvp_closed', '1')").run();
    return prepare(sql);
  };
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '1' } });
  DB.prepare = prepare;
  // The page comes back with what was sent, so nothing is lost on the way to the hosts.
  assert.equal(sent.res.status, 409);
  assert.equal(count('SELECT COUNT(*) AS n FROM open_replies'), 0);
  const page = text(sent.html);
  assert.match(page, /Replies closed before you sent this, so your reply wasn’t saved/);
  assert.doesNotMatch(page, /Thank you|We have your reply/);
});

test('the Replies page marks a shared-password reply with the same email as a household on the guest list', async () => {
  await site();
  await importGuests([`${header},email`, `${row('H1', 'H1-1', 'The Example family', 'Quinn', 'Example', 'adult', 0, '', '', ...all)},quinn@example.com`].join('\n'), 'https://x.test');
  assert.equal((await saveOpenReply(formData({ attending: 'yes', name: 'Quinn Example', email: 'Quinn@Example.com', adults: '2' }))).created, true);
  await saveOpenReply(formData({ attending: 'yes', name: 'Robin Stranger', email: 'robin@example.com', adults: '1' }));
  const page = text((await render('admin/index', { session: admin, path: '/admin/' })).html);
  assert.match(page, /Quinn Example Same email or phone as The Example family on the guest list, so check it isn’t counted twice\./);
  assert.equal(page.match(/Same email or phone as/g).length, 1, 'only the matching reply is marked');
});

test('each event list has one row per person, shared-password groups included', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Ann', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const h = await loadHousehold('H1');
  const f = formData({ rev: h.household.rev ?? '', by: 'H1-1' });
  for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
  await saveHouseholdReply(h.household, h.people, h.invitations, f);
  await saveOpenReply(formData({ name: 'Pat Lee', email: 'pat@example.com', attending: 'yes', adults: '2', children: askChildren ? '1' : '0' }));
  const csv = await (await exportCsv({ params: { kind: openEvent.slug } })).text();
  const rows = csv.trim().split('\r\n').slice(1);
  assert.equal(rows.filter((r) => r.includes(',yes,')).length, 1 + 2 + (askChildren ? 1 : 0));
  assert.ok(rows.every((r) => !/adults,/.test(r)));
});

test('a shared-password guest who left no email or phone is told to get in touch, not to send the form again', async () => {
  await site();
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'no', name: 'Quiet Person' } });
  assert.equal(sent.res.status, 303);
  const thanks = text((await render('rsvp', { path: '/rsvp/?thanks=no', session: guest(), cookie: cookiesFrom(sent.set, '__Host-saved') })).html);
  assert.match(thanks, /Thank you for letting us know/);
  assert.match(thanks, /If plans change, please get in touch/);
  assert.doesNotMatch(thanks, /same email or phone/);

  // With an email, sending the form again still works, so the page says so.
  const reach = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'no', name: 'Robin Lane', email: 'robin@example.com' } });
  const told = text((await render('rsvp', { path: '/rsvp/?thanks=no', session: guest(), cookie: cookiesFrom(reach.set, '__Host-saved') })).html);
  assert.match(told, /same email or phone/);
});

test('a shared-password guest who gave only a short phone number is told to get in touch, not to send the form again', async () => {
  await site();
  const short = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Robin Lane', phone: '555-0123', adults: '1' } });
  assert.equal(short.res.status, 303);
  const told = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest(), cookie: cookiesFrom(short.set, '__Host-saved') })).html);
  assert.match(told, /If plans change, please get in touch/);
  assert.doesNotMatch(told, /same email or phone/);

  const full = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Sam Lane', phone: '(555) 555-0124', adults: '1' } });
  assert.equal(full.res.status, 303);
  assert.match(text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest(), cookie: cookiesFrom(full.set, '__Host-saved') })).html), /same email or phone/);
});

test('the lost-link page sends invited households back for their own link, not to the shared password', async () => {
  await site();
  const html = text((await render('lost-link', { path: '/lost-link/' })).html);
  assert.match(html, /If you weren’t sent a personal link, you can sign in with the guest password/);
  assert.match(html, /If you were, ask us to send it again/);
  // Someone already signed in with the guest password is sent straight to the reply form.
  const signedIn = text((await render('lost-link', { path: '/lost-link/', session: guest() })).html);
  assert.match(signedIn, /If you weren’t sent a personal link, you can reply for .* here/);
  assert.match(signedIn, /If you were, ask us to send it again/);
});

test('a shared-password guest who comes back sees that they replied, and only from the same sign-in', async () => {
  await site();
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: { attending: 'yes', name: 'Morgan Example', email: 'morgan@example.com', adults: '3' } });
  assert.equal(sent.res.status, 303);
  const note = cookiesFrom(sent.set, '__Host-replied');
  assert.ok(note, 'a note is kept in the browser');
  const back = text((await render('rsvp', { path: '/rsvp/', session: guest('sign-in-one'), cookie: note })).html);
  assert.match(back, /You replied on .*To change it, send the form again with the same email or phone/);
  assert.doesNotMatch(back, /Please reply by/);
  const home = text((await render('index', { session: guest('sign-in-one'), cookie: note })).html);
  assert.match(home, /Thank you for your reply on/);
  assert.doesNotMatch(home, /Please reply by/);
  // Someone else signing in on the same device starts fresh.
  assert.doesNotMatch(text((await render('rsvp', { path: '/rsvp/', session: guest('sign-in-two'), cookie: note })).html), /You replied on/);
  // The form points invited households to their own link.
  assert.match(back, /Got a personal link from us\? Reply there instead/);
});

// A guest who comes back to change a headcount sees what they sent, and can start from it instead of
// typing everything again. The form starts blank unless they ask, so a reply for someone else never
// carries the earlier email, which would replace the earlier reply. The email and phone are never filled
// back in, since the next person on a shared computer could read them, and a change keeps them when left empty.
test('a shared-password guest who comes back sees what they sent, and can change it without typing it again', async () => {
  await site();
  const party = askChildren ? { adults: '2', children: '1' } : { adults: '2' };
  const form = { attending: 'yes', name: 'Morgan Example', email: 'morgan@example.com', phone: '', ...party, access: 'yes', access_detail: 'A seat near the door', ...(notes ? { note: 'See you soon' } : {}) };
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form });
  assert.equal(sent.res.status, 303);
  const note = cookiesFrom(sent.set, '__Host-replied');
  const thanks = await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest('sign-in-one'), cookie: cookiesFrom(sent.set, '__Host-saved', '__Host-sent', '__Host-replied') });
  assert.match(thanks.html, /href="\/rsvp\/\?change=1"[^>]*>\s*Change my reply/);

  const back = await render('rsvp', { path: '/rsvp/', session: guest('sign-in-one'), cookie: note });
  const shown = text(back.html);
  const people = askChildren ? '2 adults and 1 child' : '2 people';
  // The need is only said to be saved, since the sign-in lasts long after the reply (shared-device-replies.test.mjs).
  assert.match(shown, new RegExp(`What you sent ${literal(openEvent.title)}: Yes, ${people} coming Name: Morgan Example Email: m…@example\\.com Dietary or accessibility need: saved`));
  assert.doesNotMatch(back.html, /A seat near the door|morgan@example\.com/);
  // The page says what it leaves out.
  assert.match(shown, /In case someone else uses this device, we show only part of your email, and we don’t show the need or the note again here\./);
  assert.match(shown, /Change this reply to fill in the form below with it\./);
  // The plain form stays blank.
  assert.doesNotMatch(back.html, /value="Morgan Example"/);

  const change = await render('rsvp', { path: '/rsvp/?change=1', session: guest('sign-in-one'), cookie: note });
  assert.match(change.html, /name="name"[^>]*value="Morgan Example"|value="Morgan Example"[^>]*name="name"/);
  assert.doesNotMatch(change.html, /morgan@example\.com/);
  assert.match(change.html, /name="change" value="1"/);
  assert.match(change.html, /name="adults"[^>]*value="2"|value="2"[^>]*name="adults"/);
  assert.match(change.html, /name="attending" value="yes" checked|value="yes"[^>]*name="attending"[^>]*checked/);
  assert.doesNotMatch(change.html, /A seat near the door/);
  assert.match(change.html, /name="keep" value="yes" checked/);
  assert.match(text(change.html), /Change anything below and send it again\. To reply for someone else instead, start with a blank form/);
  assert.match(text(change.html), /Leave this blank to keep the email from your earlier reply/);

  // Another sign-in on the same device sees nothing of it.
  const other = await render('rsvp', { path: '/rsvp/?change=1', session: guest('sign-in-two'), cookie: note });
  assert.doesNotMatch(other.html, /Morgan Example|morgan@example\.com/);
});

// After the host moves openRsvp to another event, a reply sent for the old one belongs to that event, so the
// form for the new one never shows it as what this guest sent. A reply saved before the event was kept counts
// for whichever event takes replies now.
test('a shared-password guest sees only what they sent for the event that takes replies now', async () => {
  await site();
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: { attending: 'yes', name: 'Morgan Example', email: 'morgan@example.com', adults: '2' } });
  assert.equal(sent.res.status, 303);
  const note = cookiesFrom(sent.set, '__Host-replied');
  assert.equal(count('SELECT COUNT(*) AS n FROM open_replies WHERE event = ?', openEvent.slug), 1);
  sqlite().prepare("UPDATE open_replies SET event = 'an-older-event'").run();
  const moved = await render('rsvp', { path: '/rsvp/?change=1', session: guest('sign-in-one'), cookie: note });
  assert.doesNotMatch(moved.html, /What you sent|Your reply, ready to change|Morgan Example/);
  sqlite().prepare('UPDATE open_replies SET event = NULL').run();
  const older = await render('rsvp', { path: '/rsvp/?change=1', session: guest('sign-in-one'), cookie: note });
  assert.match(older.html, /value="Morgan Example"/);
});

test('the shared-password thank-you fits a gathering that isn’t a celebration', async () => {
  await site();
  const kind = siteConfig.kind;
  siteConfig.kind = 'other';
  try {
    const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest(), form: { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '1' } });
    const thanks = text((await render('rsvp', { path: '/rsvp/?thanks=yes', session: guest(), cookie: cookiesFrom(sent.set, '__Host-saved') })).html);
    assert.match(thanks, /We look forward to seeing you/);
    assert.doesNotMatch(thanks, /celebrate/);
  } finally { siteConfig.kind = kind; }
});
