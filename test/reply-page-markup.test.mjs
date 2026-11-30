// Guards for how the reply pages read to a screen reader and on screen: a household's questions are marked
// as needing an answer before anything is sent, a note keeps the line breaks the guest typed, and the list
// of problems that stop an import stays a list. Each one fails if the problem comes back.
import './support/astro-hooks.mjs';
import { noonOn } from './support/clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const { ensureSchema, setSetting, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'family_size', 'children', ...slugs.map(col)].join(',');
const sheet = (...rows) => [header, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const later = Date.now() + 3600_000;
const household = (h) => ({ r: 'household', h, v: 'x', exp: later });
const admin = { r: 'admin', v: 'x', exp: later };

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(sheet(['H1', 'H1-1', 'Ann', 'Lee', 'adult', '', ''], ['H1', 'H1-2', 'Bo', 'Lee', 'child', '', ''], ['H2', '', '', 'Ode', 'adult', '3', '1']), 'https://x.test');
}
async function render(page, session, form) {
  const init = { method: form ? 'POST' : 'GET', headers: { 'cf-connecting-ip': '192.0.2.7' } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${page}.astro`)).default, { request: new Request('https://x.test/', init), locals: { session, returnTo: '/' } });
  return res.text();
}

test('every question a household must answer is marked as needing an answer', async () => {
  await site();
  const named = await render('rsvp', household('H1'));
  // The question's group says it needs an answer, once, instead of each of its choices.
  for (const id of ['H1-1', 'H1-2']) {
    for (const s of slugs) {
      const group = named.match(new RegExp(`<fieldset[^>]*\\bid="f-a-${id}-${s}"[^>]*>`))?.[0] ?? '';
      assert.match(group, /\brole="radiogroup"/, `${id} for ${s}`);
      assert.match(group, /\baria-required="true"/, `${id} for ${s}`);
    }
  }
  const counted = await render('rsvp', household('H2'));
  const boxes = [...counted.matchAll(/<input id="n-[^"]*" name="n:[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.ok(boxes.length >= slugs.length);
  for (const box of boxes) assert.match(box, /\brequired\b/);
});

test('a note shows on the reply page with the line breaks the guest typed', async () => {
  await site();
  await db().prepare("UPDATE households SET coming = 1, note = 'Line one\nLine two' WHERE id = 'H1'").run();
  await setSetting('rsvp_closed', '1');
  const html = await render('rsvp', household('H1'));
  assert.match(html, /<p class="typed[^"]*"[^>]*><b[^>]*>Your note:<\/b> Line one\nLine two<\/p>/);
  assert.match(readFileSync(new URL('../src/pages/rsvp.astro', import.meta.url), 'utf8'), /\.typed \{ white-space: pre-line; \}/);
});

test('the problems that stop an import stay a list a screen reader can count', async () => {
  await site();
  const html = await render('admin/guest-list', admin, { action: 'preview', csv: 'first,last\nAnn,Lee\n' });
  const list = /<ul[^>]*class="problems[^"]*"[^>]*>/.exec(html)?.[0];
  assert.ok(list, 'the preview lists what stops the import');
  assert.doesNotMatch(list, /role=/);
});
