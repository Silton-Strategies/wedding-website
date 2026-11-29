// Guards for the help and contact page (/lost-link/) and the doors' links to it: the page is named for
// everyone who needs the hosts, not only guests who had a personal link, and once the hosts close
// replies it offers no one a way to reply. Each one fails if the problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, setSetting } = await import('../src/lib/db.ts');
const { openRsvpEvent, publicEvents } = await import('../src/lib/config.ts');
const container = await experimental_AstroContainer.create();
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
async function render(name, session = null) {
  const res = await container.renderToResponse(await page(name), {
    request: new Request(`https://x.test/${name}/`),
    locals: { session, returnTo: '/' },
  });
  return res.text();
}
const guest = { r: 'guest', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');

test('the help page is named for anyone who needs the hosts, and says how to reach them first', async () => {
  await site();
  for (const session of [null, guest]) {
    const html = await render('lost-link', session);
    assert.match(html, /<h1[^>]*>Help and contact<\/h1>/);
    assert.doesNotMatch(html, /<h1[^>]*>Lost your/);
    // How to reach the hosts comes before anything about a lost link.
    const words = text(html);
    const reach = words.search(/get in touch with/);
    assert.ok(reach >= 0 && reach < words.indexOf('Lost your personal link?'));
  }
  // The password door's link to it fits someone who never had a personal link, too.
  const door = await render('sign-in');
  assert.match(door, /<a href="\/lost-link\/">[^<]*need help\?<\/a>/);
});

test('once replies are closed, the help page offers no one a way to reply', async () => {
  await site();
  await setSetting('rsvp_closed', '1');
  for (const session of [null, guest]) {
    const words = text(await render('lost-link', session));
    assert.doesNotMatch(words, /and reply|reply for|To reply/, session ? 'signed in with the guest password' : 'signed out');
    // A visitor who isn't signed in is still told what the guest password shows, when it shows any event.
    if (!session && publicEvents.length) assert.match(words, /sign in with it to see some of the details/);
  }
  // With replies open again, a guest without a link is offered the reply form, when the site takes one.
  await setSetting('rsvp_closed', '0');
  const open = await render('lost-link', guest);
  if (openRsvpEvent) assert.match(open, /<a href="\/rsvp\/">reply for /);
  else assert.match(text(open), /To reply, you’ll need your personal link/);
});
