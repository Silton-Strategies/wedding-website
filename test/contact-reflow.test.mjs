// Guards for the hosts' email address on guest pages read on a phone. An email has no spaces, so a long one
// like a family address pushed the help, RSVP and home pages sideways at 360px, and the door's frame off
// screen. Only a browser measures layout, so this checks that every page wraps the address in the rule that
// lets it break. It fails if the address loses that rule on any of these pages.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, setSetting } = await import('../src/lib/db.ts');
const container = await experimental_AstroContainer.create();
const LONG = 'dana.and.chris.goldman.family@example.com';
const guest = { r: 'guest', v: 'x', exp: Date.now() + 3600_000 };

async function render(name, path) {
  const page = (await import(`../src/pages/${name}.astro`)).default;
  const res = await container.renderToResponse(page, { request: new Request(`https://x.test${path}`), locals: { session: guest, returnTo: '/' } });
  return res.text();
}

test('a long contact email can break on a phone instead of pushing guest pages sideways', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  await setSetting('contact', LONG);
  // Which pages tell a guest without a personal link to get in touch depends on the site's events: with an
  // event open to the guest password the home page says so once replies close, and without one it says so
  // while they are open. So each page is read both ways, and every address it shows must be able to break.
  const pages = [['lost-link', '/lost-link/'], ['rsvp', '/rsvp/'], ['index', '/']];
  const shown = new Set();
  for (const closed of ['1', '0']) {
    await setSetting('rsvp_closed', closed);
    for (const [name, path] of pages) {
      const html = await render(name, path);
      if (html.includes(`>${LONG}</a>`)) shown.add(path);
      const links = html.match(new RegExp(`<a href="mailto:${LONG.replace(/\./g, '\\.')}"`, 'g')) ?? [];
      const wrapped = html.match(new RegExp(`<span class="reach-detail[^"]*"><a href="mailto:${LONG.replace(/\./g, '\\.')}"`, 'g')) ?? [];
      assert.equal(wrapped.length, links.length, `${path} wraps every contact link in the rule that lets it break`);
    }
  }
  for (const [, path] of pages) assert.ok(shown.has(path), `${path} shows the contact email`);
  const component = readFileSync(new URL('../src/components/HostContact.astro', import.meta.url), 'utf8');
  assert.match(component, /\.reach-detail \{ overflow-wrap: anywhere; \}/);
});
