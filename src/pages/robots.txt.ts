import type { APIRoute } from 'astro';

/**
 * Lets search engines fetch any page, so they see that every page says noindex and keep it out of their
 * results. A crawler told to stay away never fetches a page, so it never sees the noindex, and a search
 * engine can still list an address it finds linked somewhere, even a personal link's, with no text.
 * Every page a stranger can fetch is the sign-in door, which holds nothing private. The file itself is
 * here so a crawler that reads it first gets plain rules, not the sign-in page.
 */
export const GET: APIRoute = () =>
  new Response('User-agent: *\nDisallow:\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
