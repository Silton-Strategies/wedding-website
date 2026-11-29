// What the error page tells whoever opens the site when something on the hosts' side is wrong. These fail
// if a used-up daily allowance is called a passing outage, or if a host trying the site on their own
// computer is sent to Cloudflare logs that don't exist there.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { SiteSetupError } = await import('../src/lib/db.ts');
const { default: ErrorPage } = await import('../src/pages/500.astro');
const container = await experimental_AstroContainer.create();

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
async function shown(error, host = 'x.test') {
  const logged = [];
  const was = console.error;
  console.error = (line) => logged.push(line);
  try {
    const res = await container.renderToResponse(ErrorPage, { request: new Request(`https://${host}/rsvp/`), props: { error } });
    return { status: res.status, page: text(await res.text()), logged: logged.join('\n') };
  } finally {
    console.error = was;
  }
}

test('a used-up D1 daily allowance says the site is paused until midnight UTC, not to try in a few minutes', async () => {
  // The wording D1 uses when an account on the free plan has used up its rows for the day.
  const limit = new Error('D1_ERROR: Exceeded D1\'s free tier daily row limit.');
  for (const error of [limit, new Error('D1_ALL failed', { cause: limit })]) {
    const { status, page, logged } = await shown(error);
    assert.equal(status, 500);
    assert.match(page, /The site is paused for today/);
    assert.match(page, /midnight UTC/);
    assert.match(page, /may not have been saved/);
    assert.doesNotMatch(page, /in a few minutes/);
    assert.match(logged, /D1 daily limit: /);
  }
  const other = await shown(new Error('network connection lost'));
  assert.doesNotMatch(other.page, /paused for today/);
  assert.match(other.page, /in a few minutes/);
});

test('a setup mistake on the hosts\' own computer points to the terminal, and online to the Cloudflare logs', async () => {
  const error = new SiteSetupError('DEMO_MODE is "true", but this database belongs to a real event.', 'This site is set up for a demo, so it is not open yet.');
  for (const host of ['localhost:4321', '127.0.0.1:8787']) {
    const { page } = await shown(error, host);
    assert.match(page, /isn't ready yet|isn’t ready yet/);
    assert.match(page, /terminal/);
    assert.match(page, /\.wrangler\/state/);
    assert.doesNotMatch(page, /Cloudflare dashboard/);
  }
  const online = await shown(error);
  assert.match(online.page, /Cloudflare dashboard/);
  assert.doesNotMatch(online.page, /\.wrangler\/state/);
});
