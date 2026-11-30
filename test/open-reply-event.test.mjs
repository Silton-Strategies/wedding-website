// Guards for shared-password replies when openRsvp moves to another event: each reply keeps the event it was
// sent for, so earlier answers aren't counted or listed for the new event, and the host is told why.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { summary } = await import('../src/lib/admin.ts');
const { readSheet } = await import('../src/lib/sheet.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const { experimental_AstroContainer } = await import('astro/container');
const container = await experimental_AstroContainer.create();
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const openEvent = config.events.find((e) => e.public && e.openRsvp);
const other = config.events.find((e) => e !== openEvent);

test('a shared-password reply sent for another event isn’t counted for the one that takes them now', { skip: !(openEvent && other) && 'this config has no second event to move openRsvp from' }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const send = async (name, email, adults) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ name, email, attending: 'yes', adults })) f.set(k, v);
    assert.equal((await saveOpenReply(f)).created, true);
  };
  await send('Casey Walker', 'casey@example.com', '3');
  assert.equal((await db().prepare("SELECT event FROM open_replies WHERE email = 'casey@example.com'").first()).event, openEvent.slug, 'the reply keeps its event');
  // Sent while openRsvp was on the other event.
  await send('Robin Shaw', 'robin@example.com', '2');
  await db().prepare("UPDATE open_replies SET event = ? WHERE email = 'robin@example.com'").bind(other.slug).run();
  // Sent before replies kept their event, so it counts where replies go now.
  await send('Jo Park', 'jo@example.com', '1');
  await db().prepare("UPDATE open_replies SET event = NULL WHERE email = 'jo@example.com'").run();

  const s = await summary();
  assert.equal(s.openCount.yesAdults, 4, 'Casey’s 3 and Jo’s 1, not Robin’s 2');
  assert.deepEqual(s.openElsewhere, [{ slug: other.slug, title: other.title, replies: 1 }]);
  const list = readSheet(await (await exportCsv({ params: { kind: openEvent.slug } })).text()).rows.map((r) => r.cells.first);
  assert.ok(!list.some((x) => /Robin/.test(x)), 'not on the new event’s list');
  const all = readSheet(await (await exportCsv({ params: { kind: 'open' } })).text()).rows.find((r) => r.cells.name === 'Robin Shaw');
  assert.ok(all.cells.counted.startsWith(`no, sent for ${other.title}`), all.cells.counted);
  const page = (await import('../src/pages/admin/index.astro')).default;
  const shown = text(await (await container.renderToResponse(page, { request: new Request('https://x.test/admin/'), locals: { session: admin, returnTo: '/admin/' } })).text());
  assert.match(shown, /1 reply here was sent for .*, which doesn’t take shared-password replies now, so it isn’t counted/);
});
