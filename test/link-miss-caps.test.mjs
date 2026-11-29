// Guards for personal-link codes that match no household: misses from many addresses stop at a cap
// across everyone that refuses without writing, so strangers can't spend the database's free daily
// writes this way, while a real link always opens; and a link that isn't working offers the way to get
// a new one instead of a button that would only count another miss. Each one fails if the problem it
// guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');
const container = await experimental_AstroContainer.create();
const linkPage = (await import('../src/pages/invitation/[code].astro')).default;

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const CODE = 'test-code-made-up-for-misses';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await auth.sha256(`link:${CODE}`), 'H1').run();
}
const writes = () => globalThis.testEnv.DB.sqlite.prepare('SELECT total_changes() AS n').get().n;
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');

/** A tap on "Open your invitation" with a code, from one address. */
async function tap(code, ip) {
  const res = await container.renderToResponse(linkPage, {
    request: new Request('https://x.test/invitation/open/', {
      method: 'POST', body: new URLSearchParams({ code }),
      headers: { 'cf-connecting-ip': ip, 'content-type': 'application/x-www-form-urlencoded' },
    }),
    locals: { session: null, returnTo: '/' },
    params: { code: 'open' },
  });
  return { status: res.status, html: res.status === 302 ? '' : await res.text() };
}

// The clock holds still at the start of a ten-minute block, so no loop below crosses into a new one.
const realNow = Date.now;
let at = Date.parse('2026-06-01T07:00:00Z');
Date.now = () => at;
test.after(() => { Date.now = realNow; });

test('misses from many addresses stop at the cap across everyone, write nothing past it, and never hold up a real link', async () => {
  await site();
  const per = 20;
  const addresses = Math.ceil(auth.LINK_MISSES_ALL_PER_WINDOW / per);
  assert.ok(per < auth.LINK_MISSES_PER_NETWORK_DAY, 'each address stays under its own cap');
  let n = 0;
  for (let a = 0; a < addresses; a++) {
    for (let i = 0; i < per && n < auth.LINK_MISSES_ALL_PER_WINDOW; i++, n++) assert.equal((await tap(`made-up-${n}`, `198.51.100.${a + 1}`)).status, 404);
  }

  // A fresh address's miss is turned away and writes nothing, however many come at once.
  const before = writes();
  const refused = await Promise.all(Array.from({ length: 50 }, (_, i) => tap(`made-up-more-${i}`, `203.0.113.${i + 1}`)));
  for (const r of refused) {
    assert.equal(r.status, 429);
    // The code was looked up first, so the page says what the lookup found.
    assert.match(text(r.html), /This personal link isn’t working/);
  }
  assert.equal(writes(), before, 'a refused miss writes nothing');

  // A real link opens from anywhere while the cap is full.
  assert.equal((await tap(CODE, '203.0.113.200')).status, 302);
  assert.equal((await tap(CODE, '198.51.100.1')).status, 302);

  // The cap across everyone lasts ten minutes, not the day.
  at += 10 * 60_000;
  assert.equal((await tap('made-up-later', '203.0.113.201')).status, 404);
});

test('a link that isn’t working offers the way to get a new one, not another tap', async () => {
  await site();
  const miss = await tap('made-up-once', '192.0.2.90');
  assert.equal(miss.status, 404);
  assert.match(text(miss.html), /This personal link isn’t working/);
  assert.doesNotMatch(miss.html, /<form/);
  assert.doesNotMatch(text(miss.html), /Open your invitation/i);
  assert.match(miss.html, /<a[^>]*href="\/lost-link\/"[^>]*>How to get a new link<\/a>/);

  // The same holds once the address has used up its own day's misses, in a fresh ten-minute block.
  at += 10 * 60_000;
  for (let i = 0; i < auth.LINK_MISSES_PER_NETWORK_DAY; i++) await tap(`made-up-${i}`, '192.0.2.91');
  const limited = await tap('made-up-again', '192.0.2.91');
  assert.equal(limited.status, 429);
  assert.match(text(limited.html), /Too many tries today/);
  assert.doesNotMatch(limited.html, /<form/);
  assert.match(limited.html, /href="\/lost-link\/"/);

  // A link that works still shows its button first.
  const shown = await container.renderToResponse(linkPage, { request: new Request(`https://x.test/invitation/${CODE}/`), locals: { session: null, returnTo: '/' }, params: { code: CODE } });
  const html = await shown.text();
  assert.match(html, /<form method="post" action="\/invitation\/open\/"/);
  assert.match(text(html), /Open your invitation/i);
});
