// Guards for a reply's dietary or accessibility need and note, which can be about someone's health. Keep
// never carries one guest's need and note into a reply under someone else's name, a household that sends
// again after a relative's change keeps the relative's need and note unless it clears them, a household
// on a shared device is reminded to sign out, and the error page still offers Sign out. Also small things
// on the reply form: Send comes back after a stopped send, an empty count isn't explained twice, both
// forms write "replied on" the same way, and a page sent back with something to fix says so in its title.
// Runs on this site's own config with one public event open to replies. Each one fails if the problem it
// guards against comes back.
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
const { ensureSchema, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { keepsFor } = await import('../src/lib/rsvp.ts');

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
async function render(name, { session = null, path = '/', method = 'GET', form, cookie, props } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.8', ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(form); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path }, props });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const cookiesFrom = (set, ...names) => names.map((n) => new RegExp(`(${n}=[^;]+)`).exec(set)?.[1]).filter(Boolean).join('; ');
const rows = () => globalThis.testEnv.DB.sqlite.prepare('SELECT name, email, access_note, note FROM open_replies ORDER BY created_at DESC, rowid DESC').all();
const NEED = 'A made-up shellfish allergy';
const NOTE = 'A made-up private note';
const sharedForm = (extra = {}) => ({ attending: 'yes', name: 'Pat Example', email: 'pat@example.com', phone: '', adults: '1', ...(config.rsvp?.askChildren ? { children: '0' } : {}), access: 'yes', access_detail: NEED, ...(notes ? { note: NOTE } : {}), ...extra });

test('Keep never puts one guest’s need and note on a reply under someone else’s name', async () => {
  await site();
  const first = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), form: sharedForm() });
  assert.equal(first.res.status, 303);
  const note = cookiesFrom(first.set, '__Host-replied');
  // The next person on the same computer presses Change this reply and types their own name and email over it.
  const other = sharedForm({ name: 'Sam Sample', email: 'sam@example.com', access: '', access_detail: '', note: '', keep: 'yes' });
  const sent = await render('rsvp', { path: '/rsvp/?change=1', method: 'POST', session: guest('sign-in-one'), cookie: note, form: other });
  assert.equal(sent.res.status, 409);
  assert.equal(rows().length, 1, 'nothing is saved yet');
  const page = text(sent.html);
  assert.match(page, /This reply has a different name from your earlier one, so it counts as a new reply beside it\. It wasn’t saved yet\./);
  assert.match(page, /from the earlier reply stays? with that reply\. If this guest has a need or a note, add it below/);
  assert.ok(!sent.html.includes(NEED) && !sent.html.includes(NOTE));
  assert.doesNotMatch(sent.html, /name="keep"/, 'the Keep box is gone, so sending again carries nothing');
  // Sent again as the page now stands, it is saved on its own, with nothing of Pat's.
  const { keep, ...again } = other;
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-one'), cookie: note, form: again })).res.status, 303);
  const [newest, older] = rows();
  assert.equal(newest.name, 'Sam Sample');
  assert.equal(newest.access_note, null);
  assert.equal(newest.note, null);
  assert.equal(older.access_note, NEED);
});

test('Keep still carries a guest’s own need and note when they change their name’s spelling or contact', () => {
  const earlier = { name: 'Pat Example', email: 'pat@example.com', phone: null, attending: 1, adults: 1, children: 0, access_note: NEED, note: NOTE };
  const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  assert.equal(keepsFor(earlier, form({ name: 'Patricia Example', email: 'PAT@example.com' })), true);
  assert.equal(keepsFor(earlier, form({ name: 'Pat Example', email: 'pat.new@example.com' })), true, 'the same name with a new email');
  assert.equal(keepsFor(earlier, form({ name: 'Pat Example', email: '', phone: '555-0142' })), true);
  assert.equal(keepsFor(earlier, form({ name: 'Sam Sample', email: 'sam@example.com' })), false);
  assert.equal(keepsFor(earlier, form({ name: 'Sam Example', email: 'pat@example.com' })), false, 'a relative using the same email');
  assert.equal(keepsFor({ ...earlier, email: null }, form({ name: 'Sam Sample', email: '' })), false);
  // A new name unticks Keep on the page too, and says so.
  const page = readFileSync(new URL('../src/pages/rsvp.astro', import.meta.url), 'utf8');
  assert.match(page, /data-keep-off>You changed the name, so Keep is unticked\./);
  assert.match(page, /keepName\.addEventListener\('change'/);
});

async function family() {
  await site();
  await importGuests([header,
    row('H1', 'H1-1', 'The Example family', 'Ada', 'Example', 'adult', 0, '', '', ...slugs.map(() => 'Y')),
    row('H1', 'H1-2', 'The Example family', 'Ben', 'Example', 'adult', 0, '', '', ...slugs.map(() => 'Y'))].join('\n'), 'https://x.test');
}
const answers = (by) => [['by', by], ...slugs.flatMap((s) => [[`a:H1-1:${s}`, 'yes'], [`a:H1-2:${s}`, 'yes']])];
const unescape = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('sending again after a relative’s change keeps the need and note only the relative added', async () => {
  await family();
  const opened = (await loadHousehold('H1')).household.rev ?? '';
  // Ben adds a need and a note from another phone while Ada's page is open.
  const ben = [['rev', opened], ...answers('H1-2'), ['access', 'yes'], ['access_detail', NEED], ...(notes ? [['note', NOTE]] : [])];
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: ben })).res.status, 303);
  // Ada sends her older form, with neither.
  const ada = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: [['rev', opened], ...answers('H1-1')] });
  assert.equal(ada.res.status, 409);
  const page = text(ada.html);
  assert.match(page, notes ? /We filled these in from the reply above, so sending it again keeps them: the dietary or accessibility need the note/ : /We filled this in from the reply above, so sending it again keeps it: the dietary or accessibility need/);
  assert.match(page, /The reply we have now has this need, so it’s filled in here\. Uncheck the box to remove it\./);
  // The link goes to the box, which shows even while the text under it is hidden.
  assert.match(ada.html, /href="#f-access"/);
  const box = /<input[^>]*name="access"[^>]*>/.exec(ada.html)?.[0] ?? '';
  assert.match(box, /id="f-access"/);
  assert.match(box, /checked/);
  const need = unescape(/<textarea[^>]*name="access_detail"[^>]*>([\s\S]*?)<\/textarea>/.exec(ada.html)?.[1] ?? '');
  assert.equal(need, NEED);
  const typedNote = unescape(/<textarea[^>]*name="note"[^>]*>([\s\S]*?)<\/textarea>/.exec(ada.html)?.[1] ?? '');
  if (notes) assert.equal(typedNote, NOTE);
  // Ada sends the form as the page now stands, and the need and note are still there.
  const rev = /name="rev" value="([^"]*)"/.exec(ada.html)?.[1] ?? '';
  const resend = [['rev', unescape(rev)], ...answers('H1-1'), ['access', 'yes'], ['access_detail', need], ...(notes ? [['note', typedNote]] : [])];
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: resend })).res.status, 303);
  const saved = (await loadHousehold('H1')).household;
  assert.equal(saved.access_note, NEED);
  if (notes) assert.equal(saved.note, NOTE);
});

test('a need that differs after a relative’s change says what the reply has now', async () => {
  await family();
  const opened = (await loadHousehold('H1')).household.rev ?? '';
  const ben = [['rev', opened], ...answers('H1-2'), ['access', 'yes'], ['access_detail', NEED]];
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: ben })).res.status, 303);
  const ada = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: [['rev', opened], ...answers('H1-1'), ['access', 'yes'], ['access_detail', 'A made-up seat near the door']] });
  assert.equal(ada.res.status, 409);
  const page = text(ada.html);
  assert.match(page, /These differ from the reply above: the dietary or accessibility need/);
  assert.match(page, new RegExp(`The reply we have now says: ${NEED}`));
});

test('a household is reminded to sign out on a shared device, where its need and note show', async () => {
  await family();
  const form = await render('rsvp', { path: '/rsvp/', session: household('H1') });
  assert.match(text(form.html), /On a shared device, sign out when you’re done\./);
  const rev = (await loadHousehold('H1')).household.rev ?? '';
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: [['rev', rev], ...answers('H1-1'), ['access', 'yes'], ['access_detail', NEED]] });
  assert.equal(sent.res.status, 303);
  const thanks = text((await render('rsvp', { path: '/rsvp/?saved=1', session: household('H1'), cookie: cookiesFrom(sent.set, '__Host-saved') })).html);
  assert.match(thanks, /Thank you/);
  assert.ok(thanks.includes(NEED));
  assert.match(thanks, /On a shared device, sign out when you’re done\./);
});

test('the error page offers Sign out to a browser that is signed in, and only then', async () => {
  const was = console.error;
  console.error = () => {};
  try {
    for (const error of [new Error('D1_ERROR: simulated outage'), new Error('D1_ERROR: exceeded D1\'s free tier daily row reads')]) {
      const signedIn = await render('500', { cookie: '__Host-site=made-up-cookie', props: { error } });
      assert.match(signedIn.html, /<form method="post" action="\/sign-out\/">/);
      const stranger = await render('500', { props: { error } });
      assert.doesNotMatch(stranger.html, /action="\/sign-out\/"/);
    }
  } finally {
    console.error = was;
  }
});

test('the reply form’s small things: Send comes back, one explanation per count, one date style, an error title', async () => {
  const page = readFileSync(new URL('../src/pages/rsvp.astro', import.meta.url), 'utf8');
  // Stop leaves the page as it was, with no event to say so.
  assert.match(page, /setTimeout\(\(\) => release\(b\), 15000\)/);
  // The hint under a count already says to choose 0.
  assert.doesNotMatch(page, /are coming\. Enter 0 if/);

  await site();
  const missing = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-three'), form: sharedForm({ name: '' }) });
  assert.equal(missing.res.status, 400);
  assert.match(missing.html, /<title>Error: RSVP · /);
  const fine = await render('rsvp', { path: '/rsvp/', session: guest('sign-in-three') });
  assert.match(fine.html, /<title>RSVP · /);

  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest('sign-in-three'), form: sharedForm() });
  const back = text((await render('rsvp', { path: '/rsvp/', session: guest('sign-in-three'), cookie: cookiesFrom(sent.set, '__Host-replied') })).html);
  // The same "November 29" a household sees, without a year.
  assert.match(back, /You replied on [A-Z][a-z]+ \d{1,2}\. To change it/);
});
