// Guards for what a reply page shows and keeps. Changing a shared-password reply never fills the whole email
// and phone back into the form, where the next person on a shared computer could read them, and leaving
// those boxes empty keeps them. Hebrew and Arabic names joined into one sentence keep their order. A start
// at 00:00 reads as the start of its day. The text a guest sends is cut between whole characters, so a
// double tap still ends on the thank-you page. A big household's reply fits the database's limit on values.
// The admin Replies page says whether replies are open and when guests have no way to reach the hosts. The
// sign-in forms keep the guest and admin passwords apart in a password manager, and the safety lines guests
// read stay on their pages. Runs on this site's own config with one public event open to replies
// (support/config-shapes.mjs). Each one fails if the problem it guards against comes back.
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdClock, atTime, noonOn } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, loadHousehold, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { clean, joinNames, ownDirections, replyLines, saveHouseholdReply, eventsOver, everyEventOver } = await import('../src/lib/rsvp.ts');
const { startClock, weekday } = await import('../src/lib/config.ts');
const { saveContact } = await import('../src/lib/contact.ts');

holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open. The tests about later days pin their own.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const openEvent = config.events.find((e) => e.public && e.openRsvp);
const last = [...slugs.map((s) => config.events.find((e) => e.slug === s).date)].sort().pop();
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const later = () => Date.now() + 3600_000;
const guest = (i) => ({ r: 'guest', v: 'x', i, exp: later() });
const household = (h) => ({ r: 'household', h, v: 'x', exp: later() });
const admin = () => ({ r: 'admin', v: 'x', exp: later() });
const FSI = '⁨';
const PDI = '⁩';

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
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\s+/g, ' ');
const cookiesFrom = (set, ...names) => names.map((n) => new RegExp(`(${n}=[^;]+)`).exec(set)?.[1]).filter(Boolean).join('; ');
const rows = () => globalThis.testEnv.DB.sqlite.prepare('SELECT name, email, phone, attending FROM open_replies ORDER BY created_at DESC, rowid DESC').all();
const party = config.rsvp?.askChildren ? { adults: '2', children: '0' } : { adults: '2' };

test('changing a shared-password reply never fills in the whole email and phone, and leaving them empty keeps them', async () => {
  await site();
  const first = { attending: 'yes', name: 'Tali Example', email: 'tali@example.com', phone: '555-0142', ...party };
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: first });
  assert.equal(sent.res.status, 303);
  const note = cookiesFrom(sent.set, '__Host-replied');

  const change = await render('rsvp', { path: '/rsvp/?change=1', session: guest('sign-in-one'), cookie: note });
  assert.doesNotMatch(change.html, /tali@example\.com|555-0142/);
  assert.match(change.html, /value="Tali Example"/);
  assert.match(text(change.html), /Email: t…@example\.com Phone: ending in 0142/);
  assert.match(text(change.html), /Leave these blank to keep the email and phone from your earlier reply/);

  // The same guest changes only the count, with the email and phone left empty.
  const again = await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: { ...first, email: '', phone: '', adults: '3', change: '1' } });
  assert.equal(again.res.status, 303);
  assert.deepEqual({ ...rows()[0] }, { name: 'Tali Example', email: 'tali@example.com', phone: '555-0142', attending: 1 });
  // A new email typed there takes the old one's place, and the phone left empty stays.
  await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: { ...first, email: 'tali.new@example.com', phone: '', change: '1' } });
  assert.deepEqual({ ...rows()[0] }, { name: 'Tali Example', email: 'tali.new@example.com', phone: '555-0142', attending: 1 });

  // Someone else on the same browser, under their own name, never sends in the earlier guest's email or phone.
  const other = await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: { ...first, name: 'Robin Other', email: '', phone: '', change: '1' } });
  assert.equal(other.res.status, 400);
  assert.match(text(other.html), /Add an email or a phone number\./);
  assert.doesNotMatch(other.html, /tali/);
  await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: { attending: 'no', name: 'Robin Other', email: '', phone: '', change: '1' } });
  assert.deepEqual({ ...rows()[0] }, { name: 'Robin Other', email: null, phone: null, attending: 0 });
});

test('text a guest sends is cut between whole characters, so a long note ending in an emoji still reads as the same reply', async () => {
  const emoji = '\u{1F389}';
  assert.equal(clean(`${'a'.repeat(999)}${emoji}`, 1000), `${'a'.repeat(999)}${emoji}`);
  const cut = clean(`${'a'.repeat(1000)}${emoji}`, 1000);
  assert.equal(cut, 'a'.repeat(1000));
  assert.equal(clean(`${emoji.repeat(3)}`, 2), emoji.repeat(2));
  for (const s of [clean(`${'b'.repeat(999)}${emoji}${emoji}`, 1000), clean(emoji.repeat(700), 1000)]) assert.doesNotMatch(s, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);

  // A household form sent twice by a double tap, with a note longer than its box that ends in an emoji.
  await site();
  await importGuests([header, row('H1', 'H1-1', 'The Example family', 'Ada', 'Example', 'adult', 0, '', '', ...slugs.map(() => 'Y'))].join('\n'), 'https://x.test');
  const rev = (await loadHousehold('H1')).household.rev ?? '';
  const form = [['rev', rev], ['by', 'H1-1'], ...slugs.map((s) => [`a:H1-1:${s}`, 'yes']), ['note', `${'n'.repeat(999)}${emoji}${emoji}`]];
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form })).res.status, 303);
  const twice = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form });
  assert.equal(twice.res.status, 303);
  assert.equal(twice.res.headers.get('Location'), '/rsvp/?saved=1');
});

test('a household of more than a hundred people who all say no saves, within the database’s limit on values', async () => {
  await site();
  const many = 110;
  // Written straight to the test database, so the test needs nothing from the import.
  const sql = globalThis.testEnv.DB.sqlite;
  sql.prepare("INSERT INTO households (id, name, status) VALUES ('H7', 'The Big family', 'invited')").run();
  for (let i = 1; i <= many; i++) {
    sql.prepare("INSERT INTO people (id, household_id, first, last, plus_ones, sort) VALUES (?, 'H7', ?, 'Example', 1, ?)").run(`H7-${i}`, `Person${i}`, i);
    for (const s of slugs) sql.prepare('INSERT INTO invitations (person_id, event) VALUES (?, ?)').run(`H7-${i}`, s);
  }
  const h = await loadHousehold('H7');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', 'H7-1');
  for (let i = 1; i <= many; i++) for (const s of slugs) f.set(`a:H7-${i}:${s}`, 'no');
  const saved = await saveHouseholdReply(h.household, h.people, h.invitations, f, { replies: h.replies });
  assert.deepEqual(saved, { missing: [] });
  assert.equal((await loadHousehold('H7')).household.coming, 0);
});

test('names in a script written right to left keep their order when the site joins them into a sentence', async () => {
  assert.equal(joinNames(['Pat', 'Sam', 'Lee']), 'Pat, Sam and Lee');
  assert.equal(joinNames(['דנה', 'אבי', 'Noa']), `${FSI}דנה${PDI}, ${FSI}אבי${PDI} and Noa`);
  assert.equal(joinNames(['ليلى']), `${FSI}ليلى${PDI}`);
  assert.equal(ownDirections('דנה, אבי and Noa Cohen'), `${FSI}דנה${PDI}, ${FSI}אבי${PDI} and Noa Cohen`);
  assert.equal(ownDirections('The Rivera family'), 'The Rivera family');
  const people = [{ id: 'p1', first: 'דנה', last: '', is_child: 0, plus_one_of: null }, { id: 'p2', first: 'אבי', last: '', is_child: 0, plus_one_of: null }, { id: 'p3', first: 'Noa', last: '', is_child: 0, plus_one_of: null }];
  const inv = people.map((p) => ({ person_id: p.id, event: 'e' }));
  const said = people.map((p) => ({ person_id: p.id, event: 'e', attending: 1 }));
  assert.equal(replyLines([{ slug: 'e', title: 'X' }], people, inv, said, false)[0].text, `${FSI}דנה${PDI}, ${FSI}אבי${PDI} and Noa`);

  // The home page greets a household whose name the site made from Hebrew names with each name set apart.
  await site();
  await importGuests([header,
    row('H2', 'H2-1', '', 'דנה', 'Cohen', 'adult', 0, '', '', ...slugs.map(() => 'Y')),
    row('H2', 'H2-2', '', 'אבי', 'Cohen', 'adult', 0, '', '', ...slugs.map(() => 'Y')),
    row('H2', 'H2-3', '', 'Noa', 'Cohen', 'adult', 0, '', '', ...slugs.map(() => 'Y'))].join('\n'), 'https://x.test');
  const home = text((await render('index', { session: household('H2') })).html);
  assert.ok(home.includes(`Welcome, ${FSI}דנה${PDI}, ${FSI}אבי${PDI} and Noa Cohen`), home.slice(0, 2000));
});

test('an event that starts at 00:00 reads as the start of its day, not as midnight the night before', async () => {
  const day = '2027-09-18';
  assert.equal(startClock(day, '00:00'), `12:00 AM (the start of ${weekday(day)})`);
  assert.equal(startClock(day, '16:30'), '4:30 PM');
  assert.equal(startClock(day, '12:00'), 'noon');
  const { default: EventCard } = await import('../src/components/EventCard.astro');
  const event = { slug: 'after-party', title: 'After-party', date: day, time: '00:00', endTime: '02:00', place: 'A made-up hall', address: [], public: true };
  const card = text(await container.renderToString(EventCard, { props: { event }, locals: { session: guest('sign-in-one') } }));
  assert.match(card, /12:00 AM \(the start of Saturday\) to 2:00 AM/);
  assert.doesNotMatch(card, /midnight/);
});

test('once the events are over, guests are no longer asked to reply, and the Replies page says where replies stand', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...slugs.map(() => 'Y'))].join('\n'), 'https://x.test');
  const after = noonOn(last, 2);
  const h = await loadHousehold('H1');
  assert.equal(eventsOver({ ...h, events: config.events }, after), true);
  assert.equal(eventsOver({ ...h, events: config.events }, noonOn(config.rsvpBy, -1)), false);
  assert.equal(everyEventOver(after), true);

  if (openEvent) {
    const shared = await atTime(after, () => render('rsvp', { path: '/rsvp/', session: guest('sign-in-one') }));
    assert.doesNotMatch(shared.html, /name="attending"/);
    assert.match(text(shared.html), /Replies are closed now that the event is over\./);
    const late = await atTime(after, () => render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: { attending: 'yes', name: 'Late Example', email: 'late@example.com', ...party } }));
    assert.equal(late.res.status, 409);
    assert.equal(rows().length, 0);
  }

  const before = text((await render('admin/index', { session: admin() })).html);
  assert.match(before, new RegExp(`Replies are open until you close them\\. The reply-by date is ${new Date(`${config.rsvpBy}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}\\. Close replies on Settings`));
  const late = text((await atTime(noonOn(config.rsvpBy, 1), () => render('admin/index', { session: admin() }))).html);
  if (config.rsvpBy < last) assert.match(late, /Replies are open\. The reply-by date was .*, and guests can still reply until you close them\./);
  const over = text((await atTime(after, () => render('admin/index', { session: admin() }))).html);
  assert.match(over, /Replies are open, but the events? (is|are) over, so guests no longer see the reply form\. Close replies on Settings/);
  await db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('rsvp_closed', '1')").run();
  assert.match(text((await render('admin/index', { session: admin() })).html), /Replies are closed\. Open replies on Settings/);
});

test('the Replies page reminds the host while guests have no way to reach them', async () => {
  await site();
  const empty = await render('admin/index', { session: admin() });
  assert.match(text(empty.html), /because How guests can reach you is empty\. Add it on Settings/);
  assert.match(empty.html, /href="\/admin\/settings\/#f-contact"/);
  await saveContact('hosts@example.com');
  assert.doesNotMatch((await render('admin/index', { session: admin() })).html, /data-no-contact/);
});

test('the guest and admin sign-in forms each name their own user, so a password manager keeps both passwords', async () => {
  const door = await render('sign-in', { path: '/sign-in/' });
  assert.match(door.html, /<input type="text" name="username" value="Guest" autocomplete="username" hidden/);
  const adminDoor = await render('admin/sign-in', { path: '/admin/sign-in/' });
  assert.match(adminDoor.html, /<input type="text" name="username" value="Admin" autocomplete="username" hidden/);
});

// Rewording a page is fine, but these lines tell guests how to keep their sign-in and their answers safe, so
// changing them should be a choice someone makes on purpose.
test('the safety lines guests read stay on their pages', async () => {
  await site();
  const door = text((await render('sign-in', { path: '/sign-in/' })).html);
  assert.match(door, /On a borrowed or shared device, use a private window, so the next person doesn’t find you signed in\./);
  assert.match(door, /Have a personal link from us\? Open it to see your own invitation and reply\./);
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...slugs.map(() => 'Y'))].join('\n'), 'https://x.test');
  const form = text((await render('rsvp', { path: '/rsvp/', session: household('H1') })).html);
  assert.match(form, /Send reply/);
  assert.match(form, /On a shared device, sign out when you’re done\./);
  assert.match(form, /We share dietary and access needs only with the people who need them to get things ready\./);
  if (openEvent) {
    const shared = text((await render('rsvp', { path: '/rsvp/', session: guest('sign-in-one') })).html);
    assert.match(shared, /Got a personal link from us\? Reply there instead/);
    assert.match(shared, /On a shared device, sign out when you’re done\./);
  }
});
