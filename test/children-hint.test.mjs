// Guards for the Children count on the shared-password form. Families count a 13-year-old differently, so
// the host's line saying who counts as a child shows under that count and is read with it. Runs on this
// site's own config with one public event open to replies and children asked (support/config-shapes.mjs).
// It fails if the line stops showing, or the count stops pointing to it.
import { useConfigShape } from './support/config-fixture.mjs';
import { noonOn } from './support/clock.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('children-hint');
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { configWarnings } = await import('../src/lib/validate.ts');
const { default: config } = await import('../event.config.ts');
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const container = await experimental_AstroContainer.create();
const guest = { r: 'guest', v: 'x', i: 'sign-in-guest', exp: Date.now() + 3600_000 };

test('the shared form says who counts as a child under the Children count', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, { request: new Request('https://x.test/rsvp/'), locals: { session: guest, returnTo: '/rsvp/' } });
  const html = await res.text();
  assert.match(html, /<input id="f-children"[^>]*aria-describedby="f-children-hint"/);
  assert.match(html, /<p class="note[^"]*" id="f-children-hint"[^>]*>Under 13<\/p>/);
  // The Adults count has no line of its own.
  assert.doesNotMatch(html, /<input id="f-adults"[^>]*aria-describedby/);
});

test('childrenHint is a setting the site reads, so the config check doesn’t call it a typo', () => {
  assert.ok(!configWarnings(config).some((w) => /childrenHint/.test(w)));
});
