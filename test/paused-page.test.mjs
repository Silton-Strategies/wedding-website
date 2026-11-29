// The "paused for today" page is read by guests in any time zone. These fail if it goes back to naming the
// reset in one country's terms, or gets the hours until midnight UTC wrong.
import { register } from 'node:module';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { default: ErrorPage } = await import('../src/pages/500.astro');
const container = await experimental_AstroContainer.create();

const limit = new Error('D1_ERROR: Exceeded D1\'s free tier daily row limit.');
async function pageAt(iso) {
  mock.timers.enable({ apis: ['Date'], now: new Date(iso).getTime() });
  const was = console.error;
  console.error = () => {};
  try {
    const res = await container.renderToResponse(ErrorPage, { request: new Request('https://x.test/'), props: { error: limit } });
    return (await res.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  } finally {
    console.error = was;
    mock.timers.reset();
  }
}

test('the paused page says how many hours until the daily reset, not what time it is in the US', async () => {
  const evening = await pageAt('2027-05-15T19:10:00Z');
  assert.match(evening, /about 5 hours from now/);
  assert.doesNotMatch(evening, /in the US|afternoon|evening/);
  assert.match(await pageAt('2027-05-15T23:30:00Z'), /less than an hour from now/);
  assert.match(await pageAt('2027-05-15T00:00:01Z'), /about 24 hours from now/);
});
