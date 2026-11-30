// A full check of a running site: the locked door, the shared guest password, a test household
// with a personal link, the reply, and the admin counts. It removes the test household, its reply and its
// shared-password reply. The counts of sign-in tries and saved replies it adds to the database's attempts
// table stay, since the site keeps them to slow down guessing. They hold no names, and the site clears them
// on its own after three days.
// It runs against the site on your own computer, because the test API it uses answers only there:
//   BASE=http://localhost:8787 GUEST_PASSWORD=… ADMIN_PASSWORD=… npm run smoke
// KEEP_TEST=1 leaves the test household in place and prints its link, so you can try it by hand.
import config from '../event.config.ts';
import { CookieJar } from './cookie-jar.mjs';

const { BASE: base, GUEST_PASSWORD, ADMIN_PASSWORD, KEEP_TEST } = process.env;
if (!base || !GUEST_PASSWORD || !ADMIN_PASSWORD) {
  console.error('Set BASE (the site address), GUEST_PASSWORD and ADMIN_PASSWORD first. See the comment at the top of this file.');
  process.exit(1);
}
const BASE = base.replace(/\/$/, '');
// On a live site this would still try the door with the hosts' passwords, which counts against their
// wrong-password caps, and could save a made-up reply to their Replies page before the test API, which
// answers only on their own computer, turned it away and left that reply behind. So it stops before sending anything.
let host;
try {
  host = new URL(BASE).hostname;
} catch {
  host = undefined;
}
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error(`npm run smoke checks only the site running on your own computer, like BASE=http://localhost:8787, and BASE is set to ${host ? `an address on ${host}` : 'something that isn\'t a web address'}. Nothing was sent. To check the live site, open it in a browser and sign in there.`);
  process.exit(1);
}
const events = config.events;
const pub = events.filter((e) => e.public);
const openEvent = pub.find((e) => e.openRsvp);
const invite = events.filter((e) => !e.public);
const col = (slug) => slug.replace(/-/g, '_');
// From the day after an event, where it takes place, the site shows no reply form for it (src/lib/rsvp.ts,
// eventsOver), so a reply step for events that are all over is skipped instead of failing. The same reckoning
// as rsvp.ts, which can't be loaded here, since it reads the site's database and Cloudflare's settings.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
const over = (list) => list.length > 0 && list.every((e) => e.date < today);
const skip = (what, list) => console.log(`skip ${what}, because ${list.length === 1 ? `${list[0].title} on ${list[0].date} is` : `every event it needs, the last on ${list.map((e) => e.date).sort().at(-1)}, is`} over, and the site takes no replies then`);

let failures = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failures++; };

class Visitor {
  jar = new CookieJar();
  get cookie() {
    return this.jar.header;
  }
  async go(path, { method = 'GET', form, json } = {}) {
    const headers = { Origin: BASE, 'User-Agent': 'event-site-smoke-test' };
    if (this.cookie) headers.Cookie = this.cookie;
    let body;
    if (form) { body = new URLSearchParams(form); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (json) { body = JSON.stringify(json); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(BASE + path, { method, headers, body, redirect: 'manual' });
    this.jar.take(res.headers.getSetCookie?.() ?? []);
    return { status: res.status, location: res.headers.get('location') ?? '', text: await res.text(), headers: res.headers };
  }
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const has = (text, s) => [s, esc(s), s.replace(/’/g, '&#39;'), s.replace(/'/g, '&#39;'), esc(s).replace(/'/g, '&#39;')].some((x) => text.includes(x));
const invitedTotal = (s) => s.counts.reduce((n, c) => n + c.invited, 0);

// 1. Nothing shows without signing in. Every address answers with the sign-in form alone.
const stranger = new Visitor();
for (const p of ['/', '/rsvp/', '/no-such-page/', ...events.map((e) => `/calendar/${e.slug}.ics`)]) {
  const r = await stranger.go(p);
  const leaks = events.some((e) => has(r.text, e.title)) || r.text.includes('BEGIN:VCALENDAR');
  ok(r.status === 200 && r.text.includes('name="password"') && !leaks, `${p} shows a stranger only the sign-in form`);
  // The sign-in page is also what a link preview sees, so it names nobody and no date unless the host chose that.
  const named = !config.showNameOnDoor && [config.siteName, config.hero.name, ...events.map((e) => e.date)].some((x) => x && has(r.text, x));
  ok(!named, `${p} shows a stranger no names or dates`);
}
// The lost-link page is open to anyone, so it names no host and no event unless the hosts chose that.
const lost = await stranger.go('/lost-link/');
const lostNamed = !config.showNameOnDoor && [config.contact, ...events.map((e) => e.title)].some((x) => x && has(lost.text, x));
ok(lost.status === 200 && !lostNamed, '/lost-link/ names no host and no event to a stranger');
const crossSite = await fetch(`${BASE}/sign-in/`, { method: 'POST', headers: { Origin: 'https://elsewhere.example', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'password=x&to=%2F', redirect: 'manual' });
ok(crossSite.status === 403, 'a form sent from another website is refused');
const admin0 = await stranger.go('/admin/');
ok(admin0.text.includes('name="password"') && !admin0.text.includes('Guest list'), '/admin/ shows a stranger only the admin sign-in');
ok((admin0.headers.get('cache-control') ?? '').includes('no-store'), 'pages are marked no-store');
// Every door's form posts to its own sign-in address, with the page to return to in a hidden field.
const wrong = await stranger.go('/sign-in/', { method: 'POST', form: { password: 'not-the-password', to: '/' } });
ok(wrong.status === 401 && !stranger.cookie, 'a wrong password is turned away');
const adminAtDoor = await stranger.go('/sign-in/', { method: 'POST', form: { password: ADMIN_PASSWORD, to: '/' } });
ok(adminAtDoor.status === 401 && !stranger.cookie, 'the admin password does not open the guest door');
const elsewhere = await stranger.go('/rsvp/', { method: 'POST', form: { password: GUEST_PASSWORD } });
ok(elsewhere.status === 400 && !stranger.cookie, 'a password sent to any address but the sign-in page is not checked');

// 2. The shared password opens the public events only.
const guest = new Visitor();
const g = await guest.go('/sign-in/', { method: 'POST', form: { password: GUEST_PASSWORD, to: '/rsvp/' } });
ok(g.status === 302 && g.location.endsWith('/rsvp/') && !!guest.cookie, 'the guest password signs in and stays on the same page');
const home = await guest.go('/');
for (const e of pub) ok(has(home.text, e.title), `guest sees ${e.title}`);
for (const e of invite) {
  ok(!has(home.text, e.title), `guest does not see ${e.title}`);
  ok((await guest.go(`/calendar/${e.slug}.ics`)).status === 404, `guest cannot download the ${e.title} calendar file`);
}
const smokeEmail = `smoke-${Date.now()}@example.com`;
let openRowId;
const openSaved = !!openEvent && !over([openEvent]);
if (openEvent && !openSaved) skip('the shared-password reply', [openEvent]);
if (openSaved) {
  let open = await guest.go('/rsvp/', { method: 'POST', form: { name: 'Smoke Test Guest', email: smokeEmail, attending: 'yes', adults: '2', children: '1', access: 'Dietary or accessibility need' } });
  // The site may answer on the same page or send the guest on to a thank-you page.
  if (open.status === 303 || open.status === 302) open = await guest.go(new URL(open.location, BASE).pathname + new URL(open.location, BASE).search);
  ok(open.status === 200 && /Thank you|We have your reply/.test(open.text), 'the shared-password reply is saved');
}
const guestAdmin = await guest.go('/admin/api/summary');
ok(!guestAdmin.text.includes('"counts"'), 'a guest cannot reach the admin page');

// 3. The admin signs in and adds a test household invited to everything.
const admin = new Visitor();
const a = await admin.go('/admin/sign-in/', { method: 'POST', form: { password: ADMIN_PASSWORD, to: '/admin/settings/' } });
ok(a.status === 302 && a.location.endsWith('/admin/settings/') && !!admin.cookie, 'the admin password signs in at /admin/ and returns to the page asked for');
const before = JSON.parse((await admin.go('/admin/api/summary')).text);
if (openSaved) {
  openRowId = before.open.find((o) => o.email === smokeEmail)?.id;
  ok(!!openRowId, 'the admin sees the shared-password reply');
}
// A private address is typed on the Settings page and only households invited to that event may see it.
const settings = (await admin.go('/admin/settings/')).text;
const guestPages = await Promise.all(['/', '/rsvp/', ...pub.map((e) => `/calendar/${e.slug}.ics`)].map(async (p) => (await guest.go(p)).text));
for (const e of events.filter((x) => x.privateAddress)) {
  const typed = settings.match(new RegExp(`name="address:${e.slug}"[^>]*>([^<]*)</textarea>`))?.[1] ?? '';
  const lines = typed.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // The town line usually matches the public place line or a public event's address, which guests may
  // see, so only the street line and any line that isn't public already count as the private address.
  const shown = [config.placeLine, ...pub.flatMap((x) => [x.place, ...(x.address ?? [])])].filter(Boolean);
  const telling = lines.filter((l, i) => i === 0 || !shown.includes(l));
  ok(!guestPages.some((t) => telling.some((l) => has(t, l))), `a shared-password guest never sees the private address for ${e.title}${lines.length ? '' : ' (no address is set yet)'}`);
  if (!e.public) ok(!guestPages.some((t) => has(t, e.title)), `a shared-password guest never sees the title ${e.title}`);
}

const hid = `TEST-${Date.now()}`;
const only = invite[0];
const csv = [
  ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', ...events.map((e) => col(e.slug)), 'email'].join(','),
  [hid, `${hid}-1`, 'Test household (deploy check)', 'Pat', 'Tester', 'adult', ...events.map(() => 'Y'), 'test@example.com'].join(','),
  // The child is invited to everything but the first invite-only event, so the check sees one event hidden from one person.
  [hid, `${hid}-2`, '', 'Sam', 'Tester', 'child', ...events.map((e) => (e === only ? 'N' : 'Y')), ''].join(','),
].join('\n');
const imp = JSON.parse((await admin.go('/admin/api/import-test', { method: 'POST', json: { csv } })).text);
const link = imp.links?.[0]?.url ?? '';
ok(link.includes('/invitation/'), 'the test household gets a personal link');

// 4. The household opens its link and replies.
const family = new Visitor();
const code = link.split('/invitation/')[1]?.replace(/\/$/, '');
const preview = await family.go(`/invitation/${code}/`);
const previewNamed = !config.showNameOnDoor && [config.siteName, config.hero.name].some((x) => x && has(preview.text, x));
ok(preview.status === 200 && preview.text.includes('Open your invitation') && !preview.text.includes('Tester') && !previewNamed, 'the link preview shows a button and no names');
ok(preview.text.includes('action="/invitation/open/"') && preview.text.includes(`value="${code}"`), 'the button sends the code from the form, not the address');
const opened = await family.go('/invitation/open/', { method: 'POST', form: { code } });
ok(opened.status === 302 && !!family.cookie, 'the button signs the household in');
const fhome = await family.go('/');
// A small household is greeted by first names and a bigger one by its household name.
const greeted = (t) => !t.includes('name="password"') && (has(t, 'Test household (deploy check)') || has(t, 'Pat'));
ok(greeted(fhome.text) && events.every((e) => has(fhome.text, e.title)), 'the household sees all its events');
const form = { by: `${hid}-1`, access: 'Dietary or accessibility need', note: 'Hello from the test' };
// The yes answers for each event, counted as they are given, so the checks below hold for any list of events.
const expectYes = Object.fromEntries(events.map((e) => [e.slug, 0]));
for (const e of events) {
  form[`a:${hid}-1:${e.slug}`] = 'yes';
  expectYes[e.slug]++;
  if (e !== only) {
    // Sam says no to the last event, so the check also sees a no. With one event, that event gets the no.
    const answer = e === events[events.length - 1] ? 'no' : 'yes';
    form[`a:${hid}-2:${e.slug}`] = answer;
    if (answer === 'yes') expectYes[e.slug]++;
  }
}
// Pat is invited to every event, so the household's form is gone only once all of them are over.
const replied = !over(events);
if (replied) {
  const reply = await family.go('/rsvp/', { method: 'POST', form });
  ok([302, 303].includes(reply.status) && reply.location.includes('saved=1'), 'the household reply is saved');
  // The thank-you shows once, on the first page after the save, so it's checked before anything else is sent.
  const thanks = await family.go('/rsvp/?saved=1');
  ok(thanks.text.includes('Thank you') && thanks.text.includes('Pat'), 'the confirmation lists who is coming');
  // A second form opened before that save still carries the old version, so it must not replace the reply.
  const stale = await family.go('/rsvp/', { method: 'POST', form: { ...form, rev: '', [`a:${hid}-1:${events[0].slug}`]: 'no' } });
  ok(stale.status === 409 && has(stale.text, 'changed since this page was opened'), 'a reply from a form opened before the last save is not saved over it');
} else {
  skip('the household reply', events);
  // With no reply saved, the counts below stay where they were.
  for (const e of events) expectYes[e.slug] = 0;
}

// 5. The admin counts include the reply.
const after = JSON.parse((await admin.go('/admin/api/summary')).text);
const yes = (s, slug) => { const c = s.counts.find((x) => x.slug === slug); return c.yesAdults + c.yesKids + (c.yesPlaces ?? 0); };
for (const e of events) ok(yes(after, e.slug) === yes(before, e.slug) + expectYes[e.slug], replied ? `the admin count for ${e.title} includes the reply (${expectYes[e.slug]} more yes)` : `the admin count for ${e.title} is unchanged`);
if (replied) {
  const csvOut = await admin.go(`/admin/export/${events[events.length - 1].slug}.csv`);
  ok(csvOut.text.includes('Tester'), 'the download for the last event includes the reply');
}

// 6. Importing the household again without Sam takes Sam off the list and keeps the link working.
const samEvents = events.filter((e) => e !== only).length;
const csvWithoutSam = csv.split('\n').filter((l) => !l.startsWith(`${hid},${hid}-2,`)).join('\n');
const again = JSON.parse((await admin.go('/admin/api/import-test', { method: 'POST', json: { csv: csvWithoutSam } })).text);
ok(again.removed === 1 && !again.links?.length, 'a re-import without Sam takes one person off and makes no new link');
const fewer = JSON.parse((await admin.go('/admin/api/summary')).text);
ok(invitedTotal(fewer) === invitedTotal(after) - samEvents, `the invited counts drop by Sam's ${samEvents} event${samEvents === 1 ? '' : 's'}`);
const still = await family.go('/');
ok(greeted(still.text), 'the household is still signed in after the re-import');

// 7. Clean up.
if (openRowId) await admin.go(`/admin/api/open/${openRowId}`, { method: 'DELETE' });
if (KEEP_TEST === '1') {
  console.log(`\nKept the test household. Its link: ${link}`);
} else {
  const del = await admin.go(`/admin/api/household/${hid}`, { method: 'DELETE' });
  ok(del.status === 200, 'the test household is removed');
  const gone = await family.go('/');
  ok(gone.text.includes('name="password"'), 'the removed household is signed out');
}
const final = JSON.parse((await admin.go('/admin/api/summary')).text);
ok(!final.open.some((o) => o.email === smokeEmail), 'the test reply is removed');
if (KEEP_TEST !== '1') {
  ok(!final.households.some((h) => h.id === hid), 'the test household is gone from the guest list');
  ok(final.counts.every((c) => {
    const b = before.counts.find((x) => x.slug === c.slug);
    return c.invited === b.invited && c.yesAdults === b.yesAdults && c.yesKids === b.yesKids && c.yesPlaces === b.yesPlaces && c.no === b.no;
  }), 'every event count is back to where it was before the test');
  if (openRowId) ok(final.openCount.replies === before.openCount.replies - 1, 'the shared-password count is back to where it was before the test');
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
