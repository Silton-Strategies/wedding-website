import { defineMiddleware } from 'astro:middleware';
import { ensureSchema } from './lib/db';
import { readSession, safeReturnPath } from './lib/auth';

/** Pages anyone can reach: the sign-in door, a personal link's "Open your invitation" step, and lost link help. */
const OPEN = [/^\/sign-in\/?$/, /^\/invitation\/[^/]+\/?$/, /^\/lost-link\/?$/, /^\/admin\/sign-in\/?$/];

/**
 * Every page goes through here before anything is shown. Without a valid sign-in, any address
 * answers with only the sign-in form, so no schedule, place or name reaches a browser that hasn't
 * been let in. Signing in there reloads the same address, which then shows the real page.
 */
export const onRequest = defineMiddleware(async (ctx, next) => {
  const url = ctx.url;
  if (url.hostname.startsWith('www.')) {
    return ctx.redirect(`${url.protocol}//${url.hostname.slice(4)}${url.pathname}${url.search}`, 301);
  }

  await ensureSchema();
  const session = await readSession(ctx.cookies, url);
  ctx.locals.session = session;

  const isOpen = OPEN.some((re) => re.test(url.pathname));
  const isAdmin = url.pathname.startsWith('/admin') && !isOpen;
  const isGet = ctx.request.method === 'GET' || ctx.request.method === 'HEAD';
  ctx.locals.returnTo = safeReturnPath(url.pathname + url.search);

  let res: Response;
  if (!session && /^\/sign-in\/?$/.test(url.pathname) && isGet) {
    // Every address shows the form now, so this older door just points home.
    return ctx.redirect('/', 301);
  } else if (isAdmin && session?.r !== 'admin') {
    res = await next('/admin/sign-in/');
  } else if (!isOpen && !session) {
    // The form takes the place of the page at the same address, so the page itself is never sent.
    res = await next('/sign-in/');
  } else {
    res = await next();
  }
  // Nothing here should be cached by a browser or shared device, or found by a search engine.
  // A photo is the one exception: once signed in, the browser may keep its own copy for a week.
  const photo = session && url.pathname.startsWith('/photos/') && res.headers.has('ETag');
  if (!photo) res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Strict-Transport-Security', 'max-age=31536000');
  res.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'",
  );
  return res;
});
