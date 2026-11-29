// Guards for how the guest and admin pages read and fit: midnight and noon are written out, a household
// name keeps its "the", an optional Hebrew name is marked as Hebrew, the calendar link is named whole,
// pages hold to a phone's width, the admin pages put focus on their messages and print whole.
// Each one fails if the problem comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { greetingName } = await import('../src/lib/rsvp.ts');
const { clock, site } = await import('../src/lib/config.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
const later = Date.now() + 3600_000;
const household = (h) => ({ r: 'household', h, v: 'x', exp: later });
const admin = { r: 'admin', v: 'x', exp: later };
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

async function freshSite() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: 'paper lantern garden' };
  await ensureSchema();
}
async function render(name, { session = null, path = '/', method = 'GET', form } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.9' } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('midnight and noon are written out, so 12:00 AM and 12:00 PM are never mixed up', () => {
  assert.equal(clock('00:00'), 'midnight');
  assert.equal(clock('12:00'), 'noon');
  assert.equal(clock('00:30'), '12:30 AM');
  assert.equal(clock('12:30'), '12:30 PM');
  assert.equal(clock('18:30'), '6:30 PM');
});

test('a household name keeps its “the”, and a family name still drops it', async () => {
  assert.equal(greetingName('The Park household'), 'the Park household');
  assert.equal(greetingName('The Lee family'), 'Lee family');
  assert.equal(greetingName('Park household'), 'Park household');
  await freshSite();
  const rows = ['A', 'B', 'C'].map((f, i) => row('H1', `H1-${i + 1}`, 'The Invented household', f, 'Invented', 'adult', 0, '', '', ...all));
  await importGuests([header, ...rows].join('\n'), 'https://x.test');
  assert.match(text((await render('index', { session: household('H1') })).html), /Welcome, the Invented household/);
});

test('an optional Hebrew name shows under the name, marked as Hebrew and read right to left', async () => {
  await freshSite();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const before = site.hero.hebrewName;
  try {
    delete site.hero.hebrewName;
    assert.doesNotMatch((await render('index', { session: household('H1') })).html, /lang="he"/);
    site.hero.hebrewName = 'אביגיל רות';
    assert.match((await render('index', { session: household('H1') })).html, /<span class="hebrew[^"]*" lang="he" dir="rtl"[^>]*>אביגיל רות<\/span>/);
  } finally {
    if (before === undefined) delete site.hero.hebrewName; else site.hero.hebrewName = before;
  }
});

test('each “Add to calendar” link is named whole, with no stray space before its colon', async () => {
  await freshSite();
  await importGuests([header, row('H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const { html } = await render('index', { session: household('H1') });
  assert.equal(html.match(/<a href="\/calendar\/[^"]+\.ics" aria-label="Add to calendar: [^"]+"/g)?.length, config.events.length);
  const [first] = site.events;
  if (/^[\w\s’]+$/.test(first.title)) assert.ok(html.includes(`aria-label="Add to calendar: ${first.title}"`), first.title);
  assert.doesNotMatch(html, /Add to calendar<span/);
});

// A grid's automatic column grows to its widest line, like the long date of a household whose events are
// all on one day, and widens the page past a 320px phone. Only a browser measures layout, so this checks
// the rule that holds each page's grid to the screen.
test('the home, RSVP and content pages hold their grid to the screen’s width', () => {
  for (const page of ['pages/index.astro', 'pages/rsvp.astro', 'pages/[page].astro']) {
    assert.match(source(page), /\.block \{[^}]*grid-template-columns: minmax\(0, 1fr\)/, page);
  }
});

test('the admin pages put focus on a message about what just happened', async () => {
  await freshSite();
  const replies = await render('admin/index', { session: admin, path: '/admin/?removed=2' });
  assert.match(replies.html, /<p class="message[^"]*" role="status" id="page-message" tabindex="-1"[^>]*>Removed 2 shared-password replies\.<\/p>/);
  assert.match(source('pages/admin/index.astro'), /\(document\.getElementById\('since-check'\) \?\? document\.getElementById\('page-message'\)\)\?\.focus\(\)/);
  const settings = await render('admin/settings', { session: admin, path: '/admin/settings/', method: 'POST', form: { contact: '', 'was:contact': '' } });
  assert.match(settings.html, /<p class="message[^"]*" role="status" id="page-message" tabindex="-1"[^>]*>Saved\.<\/p>/);
  // A field to fix takes focus first, so the message doesn't take it away.
  assert.match(source('pages/admin/settings.astro'), /document\.querySelector\('\[autofocus\]'\) \? null : document\.getElementById\('page-message'\)/);
});

test('the Replies tables print whole, column names stay whole on a narrow phone, and a page’s RSVP button doesn’t print', () => {
  const replies = source('pages/admin/index.astro');
  assert.match(replies, /@media print \{[\s\S]*?\.table-wrap \{ overflow: visible; \}/);
  assert.match(replies, /@media \(max-width: 24rem\) \{\s*\.table-wrap td \{ grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(replies, /\.table-wrap td::before \{ overflow-wrap: break-word; \}/);
  assert.match(source('pages/[page].astro'), /@media print \{ \.next \{ display: none; \} \}/);
});
