// When no event takes replies from the shared guest password, a guest who signs in with it has no form
// to fill. A kit's own sample may take such replies, so this runs on this site's own config with every
// event's openRsvp off (support/config-shapes.mjs). It fails if such a guest is asked to reply by a date.
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('no-open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { openRsvpEvent } = await import('../src/lib/config.ts');
const { ensureSchema } = await import('../src/lib/db.ts');
const container = await experimental_AstroContainer.create();

const guest = { r: 'guest', v: 'x', i: 'sign-in-guest', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('a shared-password guest with no form to fill isn’t asked to reply by a date', async () => {
  assert.equal(openRsvpEvent, undefined, 'no event in this test config takes shared-password replies');
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, { request: new Request('https://x.test/rsvp/'), locals: { session: guest, returnTo: '/rsvp/' } });
  const html = text(await res.text());
  assert.match(html, /How to reply/);
  assert.doesNotMatch(html, /Will you join us|Please reply by|Kindly reply/);
  assert.match(html, /open the personal link we sent you/);
  // Someone the password was passed on to never got a link, so the page doesn’t assume they lost one.
  assert.match(html, /If you didn’t get one, please get in touch with/);
  assert.doesNotMatch(html, /If you can’t find it/);
});
