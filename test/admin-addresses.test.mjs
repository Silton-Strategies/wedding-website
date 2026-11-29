// Guards for the admin pages' one lock, the middleware: an admin page reached by any spelling of its
// address, encoded ("/%61dmin/"), encoded twice ("/%2561dmin/"), with doubled slashes or dot steps, or
// hidden behind an address that looks like an open page, shows the admin door to a guest and to a
// stranger, whether or not Astro tidied the address before it picked the page, and a form sent to one
// changes nothing. Each one fails if the problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');
const { onRequest } = await import('../src/middleware.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const container = await experimental_AstroContainer.create();
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;

// Throwaway passwords made up for these tests.
const GUEST = 'paper lantern garden';
const ADMIN = 'throwaway-admin-password-one';
const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
}
/** Everything a form on an admin page could change, as one string to compare before and after. */
const state = () => {
  const q = (sql) => JSON.stringify(globalThis.testEnv.DB.sqlite.prepare(sql).all());
  return [q('SELECT * FROM households ORDER BY id'), q('SELECT * FROM people ORDER BY id'), q('SELECT * FROM settings ORDER BY key')].join('\n');
};

async function cookieFor(role, household) {
  let value;
  await auth.startSession({ set: (_, v) => { value = v; } }, new URL('https://x.test/'), role, household);
  return value;
}

/** The page module Astro would run for each admin route, so a request the middleware let through really runs it. */
const ADMIN_PAGES = { '/admin': 'admin/index', '/admin/settings': 'admin/settings', '/admin/guest-list': 'admin/guest-list', '/admin/sign-in': 'admin/sign-in' };

/**
 * Sends a request through the middleware as Astro hands it over: `routePattern` is the page Astro picked
 * for the address. Whatever the middleware hands on is really run, the admin door or the admin page itself.
 */
async function send(path, { method = 'GET', form, cookie, routePattern }) {
  const url = new URL(`https://x.test${path}`);
  const body = () => (form ? new URLSearchParams(form) : undefined);
  const headers = { 'cf-connecting-ip': '192.0.2.80', origin: 'https://x.test', ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) };
  const ctx = {
    url, routePattern,
    request: new Request(url, { method, headers, body: body() }),
    cookies: { get: (name) => (cookie && name === '__Host-site' ? { value: cookie } : undefined), set() {}, delete() {} },
    locals: {},
    redirect: () => { throw new Error('the middleware makes its own redirects'); },
  };
  let reached = null;
  const res = await onRequest(ctx, async (to) => {
    const run = to ?? routePattern;
    reached = run;
    const request = new Request(to ? `https://x.test${to}` : url, { method, headers, body: body() });
    if (run.startsWith('/admin/export/')) return exportCsv({ params: { kind: path.split('/').pop().replace(/\.csv$/, '') }, request, url });
    const name = to ? 'admin/sign-in' : ADMIN_PAGES[run];
    if (!name) return new Response('Not found', { status: 404 });
    return container.renderToResponse(await page(name), { request, locals: ctx.locals });
  });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, reached, set, html: await res.text() };
}

const DOOR = `/admin/sign-in/?${auth.IN_PLACE}`;
// Each spelling, with the admin page it reaches once tidied up.
const SPELLINGS = [
  ['/%61dmin/', '/admin'],
  ['//admin/', '/admin'],
  ['/%2561dmin/', '/admin'],
  ['/ADMIN/', '/admin'],
  ['/%41DMIN/', '/admin'],
  ['/x/%2e%2e/admin/', '/admin'],
  ['/%61dmin/settings/', '/admin/settings'],
  ['//admin/settings/', '/admin/settings'],
  ['/%2561dmin/settings/', '/admin/settings'],
  ['/admin//settings/', '/admin/settings'],
  ['/%61dmin%2fsettings/', '/admin/settings'],
  ['/invitation/..%2fadmin%2fsettings/', '/admin/settings'],
  ['/%61dmin/guest-list/', '/admin/guest-list'],
  ['/%61dmin/export/households.csv', '/admin/export/[kind].csv'],
  ['//admin/export/guest-list.csv', '/admin/export/[kind].csv'],
  ['/%2561dmin/export/households.csv', '/admin/export/[kind].csv'],
];

test('every spelling of an admin address shows the admin door to a guest and to a stranger', async () => {
  await site();
  const visitors = [['a guest', await cookieFor('guest')], ['a household', await cookieFor('household', 'H1')], ['a stranger', undefined]];
  for (const [path, route] of SPELLINGS) {
    // Astro may pick the admin page for the address, or, if it ever stops tidying addresses, no page at all.
    for (const routePattern of [route, '/404', path]) {
      for (const [who, cookie] of visitors) {
        const { res, reached, html } = await send(path, { cookie, routePattern });
        const what = `${who} at ${path} (Astro picked ${routePattern})`;
        assert.equal(reached, DOOR, what);
        assert.match(res.headers.get('content-type') ?? '', /text\/html/, what);
        assert.match(html, /Admin password/, what);
        assert.doesNotMatch(html, /Pat|Tester|household_id/, what);
      }
    }
  }
});

test('a form sent to any spelling of an admin address changes nothing', async () => {
  await site();
  const visitors = [await cookieFor('guest'), await cookieFor('household', 'H1'), undefined];
  // Read after the sign-ins above, which make the site's signing key the first time one is needed.
  const before = state();
  const forms = [
    { action: 'delete-everything', confirm: 'DELETE' },
    { action: 'sign-out-everyone' },
    { action: 'remove', id: 'H1' },
    { action: 'link', id: 'H1' },
    { action: 'erase', id: 'H1' },
  ];
  for (const [path, route] of SPELLINGS) {
    for (const form of forms) {
      for (const cookie of visitors) {
        const { res, reached, html } = await send(path, { method: 'POST', form, cookie, routePattern: route });
        assert.equal(reached, DOOR, `${path} ${form.action}`);
        assert.equal(res.status, 401, `${path} ${form.action}`);
        assert.match(html, /what you sent wasn’t saved/, `${path} ${form.action}`);
      }
    }
  }
  assert.equal(state(), before, 'nothing was changed, deleted or signed out');

  // The admin password itself, sent to another spelling of an admin address, isn't checked and signs no one in.
  for (const [path, route] of SPELLINGS) {
    const { res, set, html } = await send(path, { method: 'POST', form: { password: ADMIN, to: '/admin/' }, routePattern: route });
    assert.equal(res.status, 400, path);
    assert.doesNotMatch(set, /__Host-site=/, path);
    assert.match(html, /enter the admin password once more/, path);
  }
  assert.equal(state(), before);
});

test('the admin pages still open for the hosts, and the admin door still works at its own address', async () => {
  await site();
  const admin = await cookieFor('admin');
  for (const route of ['/admin', '/admin/settings', '/admin/guest-list']) {
    const { reached } = await send(`${route}/`, { cookie: admin, routePattern: route });
    assert.equal(reached, route, route);
  }
  const csv = await send('/admin/export/households.csv', { cookie: admin, routePattern: '/admin/export/[kind].csv' });
  assert.match(csv.res.headers.get('content-type'), /text\/csv/);

  const signIn = await send('/admin/sign-in/', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, routePattern: '/admin/sign-in' });
  assert.equal(signIn.reached, '/admin/sign-in');
  assert.equal(signIn.res.status, 302);
  assert.match(signIn.set, /__Host-site=/);
});
