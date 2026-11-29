// A full check of a running site: the locked door, the shared guest password, a test household
// with a personal link, the reply, and the admin counts. It removes everything it made.
// Run it against your own computer or your live site:
//   BASE=http://localhost:8787 GUEST_PASSWORD=… ADMIN_PASSWORD=… npm run smoke
// KEEP_TEST=1 leaves the test household in place and prints its link, so you can try it by hand.
import config from '../event.config.ts';

const { BASE: base, GUEST_PASSWORD, ADMIN_PASSWORD, KEEP_TEST } = process.env;
if (!base || !GUEST_PASSWORD || !ADMIN_PASSWORD) {
  console.error('Set BASE (the site address), GUEST_PASSWORD and ADMIN_PASSWORD first. See the comment at the top of this file.');
  process.exit(1);
}
const BASE = base.replace(/\/$/, '');
const events = config.events;
const pub = events.filter((e) => e.public);
const invite = events.filter((e) => !e.public);
const col = (slug) => slug.replace(/-/g, '_');

let failures = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failures++; };

class Visitor {
  cookie = '';
  async go(path, { method = 'GET', form, json } = {}) {
    const headers = { Origin: BASE, 'User-Agent': 'event-site-smoke-test' };
    if (this.cookie) headers.Cookie = this.cookie;
    let body;
    if (form) { body = new URLSearchParams(form); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (json) { body = JSON.stringify(json); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(BASE + path, { method, headers, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const pair = c.split(';')[0];
      this.cookie = /=$/.test(pair) || /expires=Thu, 01 Jan 1970/i.test(c) ? '' : pair;
    }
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
}
const admin0 = await stranger.go('/admin/');
ok(admin0.text.includes('name="password"') && !admin0.text.includes('Guest list'), '/admin/ shows a stranger only the admin sign-in');
ok((admin0.headers.get('cache-control') ?? '').includes('no-store'), 'pages are marked no-store');
const wrong = await stranger.go('/', { method: 'POST', form: { password: 'not-the-password' } });
ok(wrong.status === 401 && !stranger.cookie, 'a wrong password is turned away');
const adminAtDoor = await stranger.go('/', { method: 'POST', form: { password: ADMIN_PASSWORD } });
ok(adminAtDoor.status === 401 && !stranger.cookie, 'the admin password does not open the guest door');

// 2. The shared password opens the public events only.
const guest = new Visitor();
const g = await guest.go('/rsvp/', { method: 'POST', form: { password: GUEST_PASSWORD } });
ok(g.status === 302 && g.location.endsWith('/rsvp/') && !!guest.cookie, 'the guest password signs in and stays on the same page');
const home = await guest.go('/');
for (const e of pub) ok(has(home.text, e.title), `guest sees ${e.title}`);
for (const e of invite) {
  ok(!has(home.text, e.title), `guest does not see ${e.title}`);
  ok((await guest.go(`/calendar/${e.slug}.ics`)).status === 404, `guest cannot download the ${e.title} calendar file`);
}
const smokeEmail = `smoke-${Date.now()}@example.com`;
let openRowId;
if (pub.length) {
  let open = await guest.go('/rsvp/', { method: 'POST', form: { name: 'Smoke Test Guest', email: smokeEmail, attending: 'yes', adults: '2', children: '1', access: 'Food allergy or special accommodations' } });
  // The site may answer on the same page or send the guest on to a thank-you page.
  if (open.status === 303 || open.status === 302) open = await guest.go(new URL(open.location, BASE).pathname + new URL(open.location, BASE).search);
  ok(open.status === 200 && /Thank you|We have your reply/.test(open.text), 'the shared-password reply is saved');
}
const guestAdmin = await guest.go('/admin/api/summary');
ok(!guestAdmin.text.includes('"counts"'), 'a guest cannot reach the admin page');

// 3. The admin signs in and adds a test household invited to everything.
const admin = new Visitor();
const a = await admin.go('/admin/sign-in/', { method: 'POST', form: { password: ADMIN_PASSWORD } });
ok(a.status === 302 && !!admin.cookie, 'the admin password signs in at /admin/');
const before = JSON.parse((await admin.go('/admin/api/summary')).text);
if (pub.length) {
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
  ok(!guestPages.some((t) => lines.some((l) => has(t, l))), `a shared-password guest never sees the private address for ${e.title}${lines.length ? '' : ' (no address is set yet)'}`);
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
ok(preview.status === 200 && preview.text.includes('Open your invitation') && !preview.text.includes('Tester'), 'the link preview shows a button and no names');
const opened = await family.go(`/invitation/${code}/`, { method: 'POST', form: {} });
ok(opened.status === 302 && !!family.cookie, 'the button signs the household in');
const fhome = await family.go('/');
// A small household is greeted by first names and a bigger one by its household name.
const greeted = (t) => !t.includes('name="password"') && (has(t, 'Test household (deploy check)') || has(t, 'Pat'));
ok(greeted(fhome.text) && events.every((e) => has(fhome.text, e.title)), 'the household sees all its events');
const form = { by: `${hid}-1`, access: 'Food allergy or special accommodations', note: 'Hello from the test' };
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
const reply = await family.go('/rsvp/', { method: 'POST', form });
ok(reply.status === 302 && reply.location.includes('saved=1'), 'the household reply is saved');
const thanks = await family.go('/rsvp/?saved=1');
ok(thanks.text.includes('Thank you') && thanks.text.includes('Pat'), 'the confirmation lists who is coming');

// 5. The admin counts include the reply.
const after = JSON.parse((await admin.go('/admin/api/summary')).text);
const yes = (s, slug) => { const c = s.counts.find((x) => x.slug === slug); return c.yesAdults + c.yesKids; };
for (const e of events) ok(yes(after, e.slug) === yes(before, e.slug) + expectYes[e.slug], `the admin count for ${e.title} includes the reply (${expectYes[e.slug]} more yes)`);
const csvOut = await admin.go(`/admin/export/${events[events.length - 1].slug}.csv`);
ok(csvOut.text.includes('Tester'), 'the download for the last event includes the reply');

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
    return c.invited === b.invited && c.yesAdults === b.yesAdults && c.yesKids === b.yesKids && c.no === b.no;
  }), 'every event count is back to where it was before the test');
  if (openRowId) ok(final.openCount.replies === before.openCount.replies - 1, 'the shared-password count is back to where it was before the test');
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
