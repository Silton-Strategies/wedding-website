// Guards for the home page of a guest who came in with the shared password when no event takes replies that
// way. They're told to reply with their personal link, and told what to do if they never got one, since the
// password is often passed on to friends who weren't sent a link. Runs on this site's own config with every
// event's openRsvp off (support/config-shapes.mjs).
import { register } from 'node:module';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

register('./support/config-fixture.mjs', import.meta.url, { data: { shape: 'no-open-rsvp' } });
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { site } = await import('../src/lib/config.ts');
const container = await experimental_AstroContainer.create();

const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('a shared-password guest is told what to do without a personal link', async () => {
  // A throwaway password made up for this test.
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: 'quiet harbor lamp' };
  await ensureSchema();
  const res = await container.renderToResponse((await import('../src/pages/index.astro')).default, {
    request: new Request('https://x.test/'), locals: { session: { r: 'guest', v: 'x', i: 'sign-in-guest', exp: Date.now() + 3600_000 }, returnTo: '/' },
  });
  const html = text(await res.text());
  assert.ok(html.includes(`To reply, open the personal link we sent you. If you didn’t get one, please get in touch with ${text(site.contact).trim()}`));
});
