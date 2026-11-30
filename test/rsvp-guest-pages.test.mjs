// Guards for the guest pages around a reply: one household can't use up the database's daily writes
// by saving over and over, a family listed by size sees its adults and children read back, and the
// doors and pages say the right thing when a guest comes back, reloads, signs out late or pastes a
// link with a full stop after it. Each one fails if the problem comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import { holdClock, noonOn } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, db, loadHousehold, setSetting } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveHouseholdReply, replyLines } = await import('../src/lib/rsvp.ts');
const auth = await import('../src/lib/auth.ts');
const { onRequest } = await import('../src/middleware.ts');

// The caps count by ten-minute block and by day, so the clock holds still through every test here (support/clock.mjs).
holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
const openEvent = config.events.find((e) => e.public && e.openRsvp);

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
const count = (sql, ...args) => globalThis.testEnv.DB.sqlite.prepare(sql).get(...args)?.n ?? 0;

/** Renders a page as the middleware would hand it over. `asked` is the address the door took the place of. */
async function render(name, { session = null, path = '/', method = 'GET', form, cookie, asked, params, ip = '192.0.2.1' } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const request = new Request(`https://x.test${path}`, init);
  if (asked) Reflect.set(request, Symbol.for('astro.originPathname'), encodeURIComponent(asked));
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request, locals: { session, returnTo: path }, params });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const cookieFrom = (set, name) => new RegExp(`(${name}=[^;]+)`).exec(set)?.[1];
const guest = (i = 'sign-in-one') => ({ r: 'guest', v: 'x', i, exp: Date.now() + 3600_000 });
const household = (h) => ({ r: 'household', h, v: 'x', exp: Date.now() + 3600_000 });

/** A household's whole reply: everyone says `say` to every event they're invited to. */
async function replyAll(id, say, extra = {}) {
  const h = await loadHousehold(id);
  const listed = h.people.filter((p) => !p.plus_one_of);
  const form = { by: listed[0].id, rev: h.household.rev ?? '', ...extra };
  for (const p of listed) for (const s of slugs) if (h.invitations.some((i) => i.person_id === p.id && i.event === s)) form[`a:${p.id}:${s}`] = say;
  return form;
}
const saves = (id) => count('SELECT count AS n FROM attempts WHERE bucket = ?', `reply-save:${id}`);

test('one household’s saves stop at a daily cap, so a loop of saves can’t use up the database’s free writes', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  for (let n = 0; n < auth.REPLY_SAVES_PER_DAY; n++) {
    const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', n % 2 ? 'no' : 'yes') });
    assert.equal(sent.res.status, 303, `save ${n + 1} goes through`);
  }
  const before = (await loadHousehold('H1')).household;
  const over = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', 'yes') });
  assert.equal(over.res.status, 429);
  assert.match(text(over.html), /changed many times today, so this change wasn’t saved/);
  const after = (await loadHousehold('H1')).household;
  assert.equal(after.rev, before.rev, 'nothing was written');
  assert.equal(after.coming, before.coming);
});

test('a save someone else beat gives its try back, and a reply that changes nothing writes nothing', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const first = await replyAll('H1', 'yes', { note: 'See you soon' });
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: first })).res.status, 303);
  assert.equal(saves('H1'), 1);

  // The same answers again: nothing is written and no save is used.
  const h = await loadHousehold('H1');
  const same = await replyAll('H1', 'yes', { note: 'See you soon' });
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: same })).res.status, 303);
  assert.equal((await loadHousehold('H1')).household.rev, h.household.rev, 'the stored reply was left as it was');
  assert.equal(saves('H1'), 1);
  // Called without the saved answers, the save can't tell, so it writes as before.
  assert.deepEqual(await saveHouseholdReply(h.household, h.people, h.invitations, (() => { const f = new FormData(); for (const [k, v] of Object.entries(same)) f.set(k, v); return f; })()), { missing: [] });

  // A form opened before the last save is stale: it isn't saved and its try is given back.
  const stale = { ...(await replyAll('H1', 'no')), rev: 'an-old-version' };
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: stale });
  assert.equal(sent.res.status, 409);
  assert.equal(saves('H1'), 1);

  // A form with questions still open writes nothing and uses no save.
  const h2 = await loadHousehold('H1');
  await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: { rev: h2.household.rev ?? '' } });
  assert.equal(saves('H1'), 1);
});

test('a family listed by size reads back how many adults and how many children are coming', async () => {
  await site();
  await importGuests([header, row('F1', '', 'The Okafor family', '', 'Okafor', '', 0, 4, 2, ...all)].join('\n'), 'https://x.test');
  const [slug] = slugs;
  let h = await loadHousehold('F1');
  const form = { rev: h.household.rev ?? '' };
  for (const s of slugs) { form[`n:${s}:adults`] = '2'; form[`n:${s}:children`] = '1'; }
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('F1'), form });
  assert.equal(sent.res.status, 303);
  h = await loadHousehold('F1');
  const lines = replyLines(config.events.filter((e) => e.slug === slug), h.people, h.invitations, h.replies, true);
  assert.equal(lines[0].text, '2 adults and 1 child coming');
  const thanks = text((await render('rsvp', { path: '/rsvp/?saved=1', session: household('F1'), cookie: cookieFrom(sent.set, '__Host-saved') })).html);
  assert.match(thanks, /2 adults and 1 child coming/);
  // Once replies close, the saved reply reads the same way.
  await setSetting('rsvp_closed', '1');
  assert.match(text((await render('rsvp', { path: '/rsvp/', session: household('F1') })).html), /2 adults and 1 child coming/);
  // A family with no children listed still reads as one number.
  assert.equal(replyLines([{ slug, title: 'X' }], [{ id: 'p1', is_child: 0, plus_one_of: null }, { id: 'p2', is_child: 0, plus_one_of: null }], [{ person_id: 'p1', event: slug }, { person_id: 'p2', event: slug }],
    [{ person_id: 'p1', event: slug, attending: 1 }, { person_id: 'p2', event: slug, attending: 1 }], true)[0].text, '2 coming');
});

test('without JavaScript, a yes to a second guest keeps both guests instead of dropping one', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Riley', 'Tester', 'adult', 2, '', '', ...all)].join('\n'), 'https://x.test');
  const form = await replyAll('H1', 'yes', { 'bring:H1-1:2': 'yes', 'plus:H1-1:2': 'Taylor Quinn' });
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form })).res.status, 303);
  const guests = (await loadHousehold('H1')).people.filter((p) => p.plus_one_of);
  assert.equal(guests.length, 2);
  assert.ok(guests.some((g) => g.first === 'Taylor Quinn' && g.last === ''));
});

// Without JavaScript every guest question shows at once, so a guest can say no to the first and yes to the
// second. Counting the first anyway would put one person too many on the caterer's list.
test('without JavaScript, a no to a first guest beside a yes to a second is asked about, not guessed', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Riley', 'Tester', 'adult', 2, '', '', ...all)].join('\n'), 'https://x.test');
  const form = await replyAll('H1', 'yes', { 'bring:H1-1:1': 'no', 'bring:H1-1:2': 'yes', 'plus:H1-1:2': 'Taylor Quinn' });
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form });
  assert.equal(sent.res.status, 400);
  const page = text(sent.html);
  assert.match(page, /whether you’re bringing a guest, since you said no here but yes to a later guest/);
  assert.match(page, /This says no, but a later guest says yes\. Change one of them\./);
  // The second guest's name stays in the form, and nothing is saved.
  assert.match(sent.html, /name="plus:H1-1:2"[^>]*value="Taylor Quinn"|value="Taylor Quinn"[^>]*name="plus:H1-1:2"/);
  assert.equal((await loadHousehold('H1')).people.filter((p) => p.plus_one_of).length, 0);
});

test('“Who is answering?” is left for the guest to choose on a first reply', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Sam', 'Lee', 'adult', 0, '', '', ...all), row('H1', 'H1-2', '', 'Jo', 'Lee', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const page = (await render('rsvp', { path: '/rsvp/', session: household('H1') })).html;
  assert.doesNotMatch(page, /name="by" value="H1-\d" checked/);
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', 'yes', { by: 'H1-2' }) });
  assert.equal(sent.res.status, 303);
  // After a reply it is still left open, since the next change may come from someone else in the household,
  // and the page says who changed it last.
  const again = (await render('rsvp', { path: '/rsvp/', session: household('H1') })).html;
  assert.doesNotMatch(again, /name="by" value="H1-\d" checked/);
  assert.match(text(again), /Your household replied on .+, last changed by Jo\./);
});

test('a household_name from the sheet is the greeting, and a household of three isn’t greeted by two names', async () => {
  await site();
  await importGuests([
    header,
    row('H1', 'H1-1', 'Grandma Ruth and Grandpa Mo', 'Ruth', 'Example', 'adult', 0, '', '', ...all),
    row('H1', 'H1-2', '', 'Mo', 'Example', 'adult', 0, '', '', ...all),
    row('H2', 'H2-1', '', 'Sam', 'Rivera', 'adult', 0, '', '', ...all),
    row('H2', 'H2-2', '', 'Lee', 'Rivera', 'adult', 0, '', '', ...all),
    row('H2', 'H2-3', '', 'Ari', 'Rivera', 'child', 0, '', '', ...all),
    row('H3', 'H3-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all),
  ].join('\n'), 'https://x.test');
  assert.match(text((await render('index', { session: household('H1') })).html), /Welcome, Grandma Ruth and Grandpa Mo/);
  assert.match(text((await render('index', { session: household('H2') })).html), /Welcome, Sam, Lee and Ari Rivera/);
  assert.match(text((await render('index', { session: household('H3') })).html), /Welcome, Pat\b/);
});

test('after replies close, home tells a household without a reply that they are closed and whom to ask', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Quinn', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  await setSetting('rsvp_closed', '1');
  const home = text((await render('index', { session: household('H1') })).html);
  assert.match(home, /Replies are closed\. If something has changed, please get in touch with/);
  assert.doesNotMatch(home, /Please reply by|Finish your reply/);
  if (openEvent) assert.match(text((await render('index', { session: guest() })).html), /Replies are closed/);
});

test('the thank-you is headed “Thank you”, and the RSVP form promises nothing about a caterer', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const form = (await render('rsvp', { path: '/rsvp/', session: household('H1') })).html;
  assert.doesNotMatch(text(form), /caterer/);
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', 'yes') });
  const thanks = (await render('rsvp', { path: '/rsvp/?saved=1', session: household('H1'), cookie: cookieFrom(sent.set, '__Host-saved') })).html;
  assert.match(thanks, /<h1[^>]*>Thank you<\/h1>/);
  assert.doesNotMatch(thanks, /Will you join us/);
});

test('Sign out pressed after a sign-in already ended just says “You’re signed out”', async () => {
  await site();
  const late = await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, method: 'POST', form: {}, asked: '/sign-out/' });
  assert.match(text(late.html), /You’re signed out\./);
  assert.doesNotMatch(text(late.html), /wasn’t saved/);
  assert.equal(late.res.headers.get('Clear-Site-Data'), '"cache"');
  // A form sent from any other page still says it wasn't saved.
  const lost = await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, method: 'POST', form: { note: 'hi' }, asked: '/rsvp/' });
  assert.match(text(lost.html), /what you sent wasn’t saved/);
  // A household's form says its link may have been replaced, and the help line shows once.
  const reply = await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, method: 'POST', form: { rev: 'x' }, asked: '/rsvp/' });
  assert.match(text(reply.html), /If it doesn’t work, we may have sent you a new one/);
  assert.equal((reply.html.match(/Lost your personal link, or need help\?/g) ?? []).length, 1);
});

test('reloading “Open your invitation” points a household back to its link, not only to a password box', async () => {
  await site();
  const door = text((await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, asked: '/invitation/' })).html);
  assert.match(door, /open your personal link again from the message or card it came in/);
  assert.doesNotMatch(text((await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, asked: '/' })).html), /message or card it came in/);
});

test('reloading the address “Open your invitation” leaves goes home when signed in, and to the door when not', async () => {
  await site();
  const reload = await render('invitation/index', { path: '/invitation/', session: household('H1') });
  assert.equal(reload.res.status, 302);
  assert.equal(reload.res.headers.get('Location'), '/');
  // Without a sign-in, the middleware shows the door in its place, which reads the asked address above.
  const sent = [];
  const url = new URL('https://x.test/invitation/');
  await onRequest({
    url, routePattern: '/invitation', request: new Request(url),
    cookies: { get: () => undefined, set() {}, delete() {} }, locals: {},
    redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
  }, async (to) => { sent.push(to); return new Response('page'); });
  assert.deepEqual(sent, [`/sign-in/?${auth.IN_PLACE}`]);
});

test('a personal link pasted with a full stop after it still opens, and clears that visitor’s old wrong-link counts', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const code = 'test-code-made-up';
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await auth.sha256(`link:${code}`), 'H1').run();
  const ip = '192.0.2.80';
  const mine = await auth.clientBucket(new Request('https://x.test/', { headers: { 'cf-connecting-ip': ip } }), 'link');
  const day = (n) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);
  const add = (bucket, d) => db().prepare('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, 5)').bind(bucket, d).run();
  await add(mine, day(1));
  await add(mine, day(0));
  await add('someone-else', day(1));
  await add('someone-else', day(5));

  const opened = await render('invitation/[code]', { path: `/invitation/${code}./`, params: { code: `${code}.` }, ip });
  assert.match(opened.html, new RegExp(`name="code" value="${code}"`));
  const tap = await render('invitation/[code]', { path: '/invitation/open/', method: 'POST', form: { code: `${code}).` }, params: { code: 'open' }, ip });
  assert.equal(tap.res.status, 302);
  assert.equal(count('SELECT COUNT(*) AS n FROM attempts WHERE bucket = ? AND day < ?', mine, day(0)), 0, 'this visitor’s earlier days are gone');
  assert.equal(count('SELECT count AS n FROM attempts WHERE bucket = ? AND day = ?', mine, day(0)), 5, 'today’s count stays');
  // The invitation door doesn't say "You're invited" twice.
  assert.doesNotMatch(opened.html, /class="label[^"]*"[^>]*>[^<]*invited/i);
});

test('the lost-link page covers printed cards, and a signed-in household isn’t sent to the guest password', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const out = text((await render('lost-link', { path: '/lost-link/' })).html);
  assert.match(out, /printed card/);
  assert.match(out, /Back to sign in/);
  const signedIn = text((await render('lost-link', { path: '/lost-link/', session: household('H1') })).html);
  assert.doesNotMatch(signedIn, /sign in with the guest password/);
  assert.match(signedIn, /Back to the home page/);
});
