import type { APIRoute } from 'astro';
import { importGuests, summary, deleteHousehold } from '../../../lib/admin';
import { db } from '../../../lib/db';
import { isDemo } from '../../../lib/env';

/**
 * A small JSON door for the end-to-end check (scripts/smoke.mjs). It signs in as admin like a person would,
 * adds a test household, replies as it, and cleans up. Admin only (checked in the middleware), and only on
 * the host's own computer, so a deployed site has no way in that skips the admin pages.
 */
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const local = (url: URL) => url.hostname === 'localhost' || url.hostname === '127.0.0.1';

export const GET: APIRoute = async ({ params, url }) => {
  if (!local(url)) return json({ error: 'not found' }, 404);
  if (params.path !== 'summary') return json({ error: 'not found' }, 404);
  const s = await summary();
  return json({ counts: s.counts, openCount: s.openCount, households: s.households.map((h) => ({ id: h.id, name: h.name, coming: h.coming, is_test: h.is_test })), open: s.open.map((o) => ({ id: o.id, email: o.email })) });
};

export const POST: APIRoute = async ({ params, request, url }) => {
  if (!local(url)) return json({ error: 'not found' }, 404);
  if (isDemo()) return json({ error: 'the demo saves nothing' }, 403);
  if (params.path !== 'import-test') return json({ error: 'not found' }, 404);
  const { csv } = (await request.json()) as { csv: string };
  return json(await importGuests(csv, url.origin, { isTest: true }));
};

export const DELETE: APIRoute = async ({ params, url }) => {
  if (!local(url)) return json({ error: 'not found' }, 404);
  if (isDemo()) return json({ error: 'the demo saves nothing' }, 403);
  const [kind, id] = (params.path ?? '').split('/');
  if (kind === 'household' && id) {
    const h = await db().prepare('SELECT is_test FROM households WHERE id = ?').bind(id).first<{ is_test: number }>();
    if (!h?.is_test) return json({ error: 'only test households can be deleted here' }, 400);
    await deleteHousehold(id);
    return json({ ok: true });
  }
  if (kind === 'open' && id) {
    await db().prepare("DELETE FROM open_replies WHERE id = ? AND email LIKE 'smoke-%@example.com'").bind(id).run();
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
};
