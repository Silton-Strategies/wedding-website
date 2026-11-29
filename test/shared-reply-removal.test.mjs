// Guards for removing shared-password replies on the Replies page: the room a removed reply gives back
// goes only to the guest password that counted it, each Remove button names one reply a screen reader
// can tell from the rest, and the printed page keeps column headings whole with no empty Remove column.
// Each one fails if the problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { holdClock } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { resolveBucket, giveBackOpenReplies } = await import('../src/lib/auth.ts');
const container = await experimental_AstroContainer.create();

// The counts go by UTC day and ten-minute block, so the clock holds still for every test here.
const now = holdClock();
const day = new Date(now).toISOString().slice(0, 10);
const sentNow = new Date(now).toISOString().slice(0, 19).replace('T', ' ');
const admin = { r: 'admin', v: 'x', exp: now + 3600_000 };
const sqlite = () => globalThis.testEnv.DB.sqlite;
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

// Throwaway passwords made up for these tests.
const OLD = 'paper lantern garden';
const NEW = 'copper kettle meadow';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: OLD };
  await ensureSchema();
}
const setCount = async (bucket, n) => sqlite().prepare('INSERT OR REPLACE INTO attempts (bucket, day, count) VALUES (?, ?, ?)').run(await resolveBucket(bucket), day, n);
const countOf = async (bucket) => sqlite().prepare('SELECT count FROM attempts WHERE bucket = ? AND day = ?').get(await resolveBucket(bucket), day)?.count ?? 0;

test('a removed reply gives its room back under the password that counted it', async () => {
  await site();
  await setCount('open-rsvp:all', 3);
  await giveBackOpenReplies([sentNow]);
  assert.equal(await countOf('open-rsvp:all'), 2);
});

test('after the guest password changes, removing a reply sent under the old one gives the new one no extra room', async () => {
  await site();
  // Three junk replies counted under the old password, then the host changes it and one real reply comes in.
  await setCount('open-rsvp:all', 3);
  globalThis.testEnv.GUEST_PASSWORD = NEW;
  await setCount('open-rsvp:all', 1);
  await giveBackOpenReplies([sentNow, sentNow, sentNow]);
  assert.equal(await countOf('open-rsvp:all'), 1, 'the new password keeps its count, since the removed replies may not be its own');
  globalThis.testEnv.GUEST_PASSWORD = OLD;
  assert.equal(await countOf('open-rsvp:all'), 3);
});

test('once the old password’s count for the day is empty, the new password’s replies give their room back again', async () => {
  await site();
  await setCount('open-rsvp:all', 0);
  globalThis.testEnv.GUEST_PASSWORD = NEW;
  await setCount('open-rsvp:all', 2);
  await giveBackOpenReplies([sentNow]);
  assert.equal(await countOf('open-rsvp:all'), 1);
});

test('each Remove button on the Replies page names a different reply, even when a newer reply replaced an older one', async () => {
  await site();
  const add = sqlite().prepare("INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES (?, ?, 'riley@example.com', 1, 1, ?)");
  add.run('o1', 'Riley Testperson', '2026-05-01 14:00:00');
  add.run('o2', 'Riley Testperson', '2026-05-01 15:30:00');
  add.run('o3', 'Riley Testperson', '2026-05-01 15:30:20');
  // Someone else of the same name, in the same minute, with another email.
  sqlite().prepare("INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES ('o4', 'Riley Testperson', 'other@example.com', 1, 1, '2026-05-01 15:30:40')").run();
  const page = (await import('../src/pages/admin/index.astro')).default;
  const res = await container.renderToResponse(page, { request: new Request('https://x.test/admin/'), locals: { session: admin, returnTo: '/admin/' } });
  const html = await res.text();
  const names = [...html.matchAll(/<button class="mini" type="submit">Remove<span class="visually-hidden">([^<]*)<\/span><\/button>/g)].map((m) => m[1].replace(/&#39;|&rsquo;/g, '’').trim());
  assert.equal(names.length, 4);
  assert.equal(new Set(names).size, names.length, `every name differs: ${names.join(' | ')}`);
  assert.equal(names.filter((x) => /replaced reply/.test(x)).length, 2, 'the replies that no longer count say so');
  assert.ok(names.every((x) => /^Riley Testperson’s (replaced )?reply from /.test(x)));
});

test('the printed Replies page keeps column headings whole and leaves out the Remove column', () => {
  const page = source('pages/admin/index.astro');
  const print = /@media print \{([\s\S]*?)\n  \}/.exec(page)?.[1] ?? '';
  assert.match(print, /\.table-wrap thead th \{ overflow-wrap: break-word; \}/);
  assert.match(print, /\.table-wrap \.remove-col \{ display: none; \}/);
  assert.match(page, /<th role="columnheader" scope="col" class="remove-col">/);
  assert.match(page, /<td role="cell" class="remove-col">/);
});

test('a personal link that isn’t working offers how to get a new one, not a button that seems to make one', () => {
  const page = source('pages/invitation/[code].astro');
  assert.match(page, /<Button href="\/lost-link\/">How to get a new link<\/Button>/);
  assert.doesNotMatch(page, />Get a new link</);
});
