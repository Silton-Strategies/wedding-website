// Guards for the guest and admin pages: a way for guests to reach the hosts that
// never sits in the site's files, safe to show as a link; event titles read right in sentences; the guest
// password page and the RSVP page say what a shared-password guest can really do; a question's hidden
// words are read out as one phrase; the reminder above Send keeps count; and the admin pages fit a phone.
// Each one fails if the problem comes back.
import './support/astro-hooks.mjs';
import { noonOn } from './support/clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import { literal, asHtml } from './support/event-words.mjs';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const { site: siteConfig } = await import('../src/lib/config.ts');
const { ensureSchema, getSetting, setSetting } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { reachFor, checkContact, CONTACT_KEY } = await import('../src/lib/contact.ts');
const { theEvent } = await import('../src/components/event-title.ts');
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
async function render(name, { session = null, path = '/', method = 'GET', form } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.7' } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const request = new Request(`https://x.test${path}`, init);
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request, locals: { session, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const later = Date.now() + 3600_000;
const guest = { r: 'guest', v: 'x', i: 'sign-in-guest', exp: later };
const admin = { r: 'admin', v: 'x', exp: later };
const household = (h) => ({ r: 'household', h, v: 'x', exp: later });

test('a saved email or phone becomes a link only when it is plainly one, so nothing typed can turn into a script or a hidden recipient', () => {
  assert.deepEqual(reachFor('dana@example.com'), { text: 'dana@example.com', href: 'mailto:dana@example.com' });
  assert.deepEqual(reachFor(' (555) 010-0142 '), { text: '(555) 010-0142', href: 'tel:5550100142' });
  assert.deepEqual(reachFor('+1 555 0100'), { text: '+1 555 0100', href: 'tel:+15550100' });
  for (const bad of ['javascript:alert(1)', 'dana@example.com?cc=someone@example.com', 'dana@example.com&bcc=x@example.com', '"><script>x</script>', 'dana@@example.com', 'a..b@example.com', '12345']) {
    assert.equal(reachFor(bad)?.href ?? null, null, `no link for ${bad}`);
  }
  assert.equal(reachFor(''), null);
  assert.equal(checkContact('').error, undefined, 'an empty box clears the setting');
  assert.equal(checkContact('dana@example.com').error, undefined);
  assert.match(checkContact('call Dana').error, /one email address.*or one phone number/);
  assert.match(checkContact(`${'a'.repeat(130)}@example.com`).error, /Keep it to 120 characters/);
});

test('Settings keeps how guests can reach the hosts in the database, refuses anything else, and Delete everything clears it', async () => {
  await site();
  const saved = await render('admin/settings', { session: admin, method: 'POST', path: '/admin/settings/', form: { contact: 'dana@example.com', 'was:contact': '' } });
  assert.match(text(saved.html), /Saved\./);
  assert.equal(await getSetting(CONTACT_KEY), 'dana@example.com');
  assert.match(saved.html, /<input id="f-contact"[^>]*value="dana@example\.com"/);

  // Something that isn't an email or phone is kept in the box with its own message, and the saved one stays.
  const bad = await render('admin/settings', { session: admin, method: 'POST', path: '/admin/settings/', form: { contact: 'ask at the door', 'was:contact': 'dana@example.com', rsvp_closed: 'on', 'was:rsvp_closed': '' } });
  assert.match(text(bad.html), /Saved, except how guests can reach you/);
  assert.match(bad.html, /id="f-contact-error"[^>]*>Enter one email address/);
  assert.match(bad.html, /<input id="f-contact"[^>]*value="ask at the door"[^>]*aria-invalid="true"[^>]*autofocus/);
  assert.equal(await getSetting(CONTACT_KEY), 'dana@example.com');
  assert.equal(await getSetting('rsvp_closed'), '1', 'the other settings were still saved');

  const gone = await render('admin/settings', { session: admin, method: 'POST', path: '/admin/settings/', form: { action: 'delete-everything', confirm: 'DELETE' } });
  assert.match(text(gone.html), /How guests can reach you was cleared as well/);
  assert.equal(await getSetting(CONTACT_KEY), null);
});

test('signed-in guests see the hosts’ email as a link wherever they are told to get in touch, and nobody signed out does', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Quinn', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  // The address sits in a span that lets a long one break on a phone (test/contact-reflow.test.mjs).
  const link = /get in touch with [^<]*at <span class="reach-detail[^"]*"><a href="mailto:dana@example\.com"[^>]*>dana@example\.com<\/a><\/span>/;

  // With nothing saved, the sentences still end with the names alone.
  await setSetting('rsvp_closed', '1');
  assert.match(text((await render('index', { session: household('H1') })).html), new RegExp(`get in touch with ${config.contact}\\.`));
  assert.match(text((await render('lost-link', { path: '/lost-link/', session: guest })).html), new RegExp(`get in touch with ${config.contact}\\.`));

  await setSetting(CONTACT_KEY, 'dana@example.com');
  assert.match((await render('index', { session: household('H1') })).html, link);
  assert.match((await render('rsvp', { path: '/rsvp/', session: household('H1') })).html, link);
  assert.match((await render('rsvp', { path: '/rsvp/', session: guest })).html, link);
  assert.match((await render('lost-link', { path: '/lost-link/', session: guest })).html, link);
  const out = await render('lost-link', { path: '/lost-link/' });
  assert.doesNotMatch(out.html, /dana@example\.com/, 'the lost-link page is open to anyone, so a visitor who isn’t signed in never sees it');
});

test('a saved contact that isn’t an email or phone shows as plain, escaped text', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Quinn', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  await setSetting('rsvp_closed', '1');
  await setSetting(CONTACT_KEY, '<b onclick="x()">Dana</b>');
  const { html } = await render('index', { session: household('H1') });
  assert.doesNotMatch(html, /<b onclick/);
  assert.match(html, /at <span class="reach-detail[^"]*">&lt;b onclick=/);
  assert.doesNotMatch(html, /href="(mailto|tel|javascript):[^"]*Dana/);
});

test('an event’s title reads right in a sentence, with or without its own “The” or a name in front', () => {
  assert.equal(theEvent('Shabbat Dinner'), 'the Shabbat Dinner');
  assert.equal(theEvent('Shabbat Dinner', true), 'The Shabbat Dinner');
  assert.equal(theEvent('The Kiddush'), 'the Kiddush');
  assert.equal(theEvent('the Kiddush', true), 'The Kiddush');
  assert.equal(theEvent('Avery’s Service'), 'Avery’s Service');
  assert.equal(theEvent("Sam and Lee's Party", true), "Sam and Lee's Party");
  assert.equal(theEvent('Theater Night'), 'the Theater Night', 'a word that only starts with “the” still gets one');
});

test('the lost-link page tells a shared-password guest they’re already signed in with it, instead of to sign in again', async () => {
  await site();
  const html = text((await render('lost-link', { path: '/lost-link/', session: guest })).html);
  assert.match(html, /You’re signed in with the guest password/);
  assert.doesNotMatch(html, /you can sign in with/);
  if (openEvent) {
    assert.match((await render('lost-link', { path: '/lost-link/', session: guest })).html, /<a href="\/rsvp\/">reply for /);
    assert.match(html, /If you were, ask us to send it again/);
  } else assert.match(html, /To reply, you’ll need your personal link/);
  // Someone who isn't signed in is still offered the guest password, when it shows any event.
  const out = text((await render('lost-link', { path: '/lost-link/' })).html);
  if (config.events.some((e) => e.public)) assert.match(out, /sign in with (it|the guest password)/);
  else assert.doesNotMatch(out, /guest password/);
});

// A label may sit in a <bdi>, which keeps a name in another script from pulling the punctuation after it.
const bdi = (words) => `(?:<bdi[^>]*>)?${words}(?:</bdi>)?`;

test('a question with hidden words after its label is read out as one phrase, without a space before its comma or question mark', async () => {
  await site();
  const [e] = siteConfig.events;
  await importGuests([header,
    row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all),
    row('H1', 'H1-2', '', 'Jo', 'Tester', 'adult', 0, '', '', ...all),
    row('H2', 'H2-1', '', '', '', '', 0, 3, '', ...all),
  ].join('\n'), 'https://x.test');
  const named = (await render('rsvp', { path: '/rsvp/', session: household('H1') })).html;
  assert.match(named, new RegExp(`<span aria-hidden="true"[^>]*>${bdi('Pat Tester')}</span><span class="visually-hidden[^"]*"[^>]*>${bdi('Pat Tester')}, ${literal(asHtml(e.title))}</span>`));
  const counted = (await render('rsvp', { path: '/rsvp/', session: household('H2') })).html;
  assert.match(counted, new RegExp(`<span aria-hidden="true"[^>]*>${bdi('How many of you are coming\\?')}</span><span class="visually-hidden[^"]*"[^>]*>(?:<bdi[^>]*>)?How many of you are coming(?:</bdi>)? to ${literal(asHtml(theEvent(e.title)))}\\?</span>`));
});

test('the reminder above Send counts the questions still open, and calls a number over its limit what it is', async () => {
  await site();
  await importGuests([header, row('H2', 'H2-1', '', '', '', '', 0, 3, '', ...all)].join('\n'), 'https://x.test');
  const { html } = await render('rsvp', { path: '/rsvp/', session: household('H2') });
  const script = /const isOpenCount[\s\S]*?\n  const openWords = \(fields\) => \{[\s\S]*?\n  \};/.exec(html)?.[0];
  assert.ok(script, 'the page’s own counting code is found');
  const openWords = new Function(`${script}; return openWords;`)();
  const radio = () => ({ matches: () => false, querySelector: () => null });
  const box = (value, max = 3) => ({ matches: (s) => s === '.count-field', querySelector: () => ({ value, max: String(max) }) });
  assert.equal(openWords([radio(), radio(), box('')]), 'Almost there. Please answer the 3 questions marked above.');
  assert.equal(openWords([radio()]), 'Almost there. Please answer the question marked above.');
  assert.equal(openWords([box('9')]), 'Almost there. Choose a number from 0 to 3 for the question marked above.');
  assert.equal(openWords([box('9'), radio()]), 'Almost there. Please check the 2 questions marked above.');
  // The count is redone as answers come in, not only on Send.
  assert.match(html, /const left = \[\.\.\.form\.querySelectorAll\('\.field--missing'\)\]\.filter\(\(f\) => !f\.closest\('\[hidden\]'\) && stillOpen\(f\)\);/);
  assert.match(html, /checkError\.textContent = words/);
});

test('the Replies and Settings pages stay inside a phone screen at large text', async () => {
  await site();
  const page = await render('admin/index', { session: admin, path: '/admin/' });
  assert.equal(page.res.status, 200);
  assert.match(page.html, /<thead role="rowgroup">/);
  const replies = readFileSync(new URL('../src/pages/admin/index.astro', import.meta.url), 'utf8');
  const settings = readFileSync(new URL('../src/pages/admin/settings.astro', import.meta.url), 'utf8');
  const global = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  // A grid's automatic column grows to its widest child, so each grid is held to the screen.
  for (const [name, src, classes] of [['Replies', replies, ['block', 'panel', 'count']], ['Settings', settings, ['block', 'form']]]) {
    for (const c of classes) assert.match(src, new RegExp(`\\.${c} \\{[^}]*grid-template-columns: minmax\\(0, 1fr\\)`), `${name} .${c}`);
  }
  // The hidden table head of the phone cards is a block, so its cells can't widen the page.
  assert.match(replies, /@media \(max-width: 40rem\) \{[\s\S]*\.table-wrap thead, \.table-wrap thead tr, \.table-wrap thead th \{ display: block; \}/);
  // A long word in a page title breaks instead of pushing the page sideways.
  assert.match(global, /\.name, \.title, \.heading \{[^}]*overflow-wrap: anywhere/);
});

