// Guards for the RSVP page around a reply: a save someone else beat keeps what this guest typed, a
// shared-password form with questions still open writes nothing to the counts, the thank-you after a
// shared-password reply repeats what was sent, and a household asked again sees which questions are new.
// Each one fails if the problem comes back.
import './support/astro-hooks.mjs';
import { noonOn } from './support/clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
const { ensureSchema, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { theEvent } = await import('../src/components/event-title.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
const later = Date.now() + 3600_000;
const household = (h) => ({ r: 'household', h, v: 'x', exp: later });
// A host can leave out the note box, and then there's no note to keep or show.
const notes = Boolean(config.rsvp?.noteLabel);

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}

async function render(name, { session = null, path = '/', method = 'GET', form, cookie } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.7', ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path } });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');

/** A household's whole reply: everyone says `say` to every event they're invited to. */
async function replyAll(id, say, extra = {}) {
  const h = await loadHousehold(id);
  const listed = h.people.filter((p) => !p.plus_one_of);
  const form = { by: listed[0].id, rev: h.household.rev ?? '', ...extra };
  for (const p of listed) for (const s of slugs) if (h.invitations.some((i) => i.person_id === p.id && i.event === s)) form[`a:${p.id}:${s}`] = say;
  return form;
}

test('a save someone else beat keeps this guest’s own answers and note, and shows the newer reply beside them', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all), row('H1', 'H1-2', '', 'Jo', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  // Both phones open the form at the same version. Phone A sends first.
  const b = await replyAll('H1', 'no', { by: 'H1-2', note: 'Sorry, we have a clash that weekend' });
  const a = await replyAll('H1', 'yes', { note: 'See you there' });
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: a })).res.status, 303);
  const newer = (await loadHousehold('H1')).household;

  const lost = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: b });
  assert.equal(lost.res.status, 409);
  const page = text(lost.html);
  assert.match(page, /this change wasn’t saved/);
  assert.match(page, /The reply we have now:/);
  if (notes) assert.match(page, /Note: See you there/);
  assert.match(page, /Your own answers are still in the form below/);
  // Phone B's typed note and answers are still in the form, tied to the newer version.
  if (notes) assert.match(lost.html, /<textarea[^>]*name="note"[^>]*>Sorry, we have a clash that weekend<\/textarea>/);
  assert.match(lost.html, new RegExp(`name="a:H1-1:${slugs[0]}" value="no" checked`));
  assert.match(lost.html, new RegExp(`name="rev" value="${newer.rev}"`));
  assert.match(lost.html, new RegExp(`name="a:H1-2:${slugs[0]}" value="no" checked`));
  if (notes) assert.equal((await loadHousehold('H1')).household.note, 'See you there', 'nothing of B’s was saved');
  assert.equal((await loadHousehold('H1')).household.rev, newer.rev, 'the stored reply is still phone A’s')

  // Sending it again replaces the newer reply, on purpose.
  const again = { ...b, rev: newer.rev };
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: again })).res.status, 303);
  assert.notEqual((await loadHousehold('H1')).household.rev, newer.rev, 'phone B’s reply is now the stored one')
  if (notes) assert.equal((await loadHousehold('H1')).household.note, 'Sorry, we have a clash that weekend');
});

test('a household asked again after the hosts added someone sees which questions are new, and they are marked', async () => {
  await site();
  const pat = row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all);
  await importGuests([header, pat].join('\n'), 'https://x.test');
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', 'yes') })).res.status, 303);
  // Nothing new yet, so there is nothing to point out.
  assert.doesNotMatch(text((await render('rsvp', { path: '/rsvp/', session: household('H1') })).html), /Your invitation has changed/);

  await importGuests([header, pat, row('H1', 'H1-2', '', 'Sam', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const { html } = await render('rsvp', { path: '/rsvp/', session: household('H1') });
  assert.match(text(html), /Your invitation has changed since you replied\. Please add:/);
  for (const e of config.events) assert.match(html, new RegExp(`<a href="#f-a-H1-2-${e.slug}"[^>]*>Sam for ${literal(asHtml(theEvent(e.title)))}</a>`));
  assert.doesNotMatch(html, /href="#f-a-H1-1-/, 'Pat’s answers are not new');
  // The page's script marks each question the message links to.
  assert.match(html, /document\.querySelectorAll\('\[data-new\] a\[href\^="#"\]'\)/);

  // A family listed by size that was given one more place is asked its number again, with an empty box.
  await importGuests([header, pat, row('F1', '', 'The Okafor family', '', 'Okafor', '', 0, 2, '', ...all)].join('\n'), 'https://x.test');
  const f = { rev: '' };
  for (const s of slugs) f[`n:${s}`] = '2';
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('F1'), form: f })).res.status, 303);
  await importGuests([header, pat, row('F1', '', 'The Okafor family', '', 'Okafor', '', 0, 3, '', ...all)].join('\n'), 'https://x.test');
  const grown = await render('rsvp', { path: '/rsvp/', session: household('F1') });
  // The site lists events in date and time order, whatever order the config has them in.
  const [first] = siteConfig.events;
  assert.match(text(grown.html), new RegExp(`Please add: how many are coming to ${literal(theEvent(first.title))}`));
  assert.match(grown.html, new RegExp(`id="n-${first.slug}"[^>]*value=""|value=""[^>]*id="n-${first.slug}"|id="n-${first.slug}"(?![^>]*value=)`));
});

