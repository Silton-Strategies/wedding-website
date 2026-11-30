import { defineMiddleware } from 'astro:middleware';
import type { APIContext } from 'astro';
import { ensureSchema } from './lib/db';
import { IN_PLACE, isAdminPath, isForeignPost, readSession, safeReturnPath, sessionWithoutDatabase, type Session } from './lib/auth';
import { blankPrivate, hideLinkCodes } from './lib/log';

/** Addresses of the computer the site is being tried out on, where there is no https. */
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

/** A personal link's "Open your invitation" step, whose address holds the link's code. */
const LINK_STEP = /^\/invitation\/[^/]+\/?$/;
/** Pages anyone can reach: the sign-in doors, a personal link's "Open your invitation" step, the help and contact page and robots.txt. */
const OPEN = [/^\/sign-in\/?$/, LINK_STEP, /^\/lost-link\/?$/, /^\/admin\/sign-in\/?$/, /^\/robots\.txt$/];
/**
 * Pages built from the site's own files that, for a shared-password guest, read nothing from the database:
 * the home page, the pages in content/pages, the not-found page, calendar files and photos. While the
 * database isn't answering, they may still show to a shared-password or host sign-in, with only what the
 * shared password opens, so a guest on the way can find the time and place (sessionWithoutDatabase).
 */
const WITHOUT_DATABASE = ['/', '/[page]', '/404', '/calendar/[slug].ics', '/photos/[name]'];

/** A setup mistake is never covered over, so the hosts see what to change. */
const isSetupError = (err: unknown) => err instanceof Error && (err.name === 'SiteSetupError' || (err.cause instanceof Error && err.cause.name === 'SiteSetupError'));

/**
 * An address as a page might be picked from it: decoded (twice over, for "%2561" written for "%61"),
 * with doubled slashes and "." and ".." steps taken out, in lower case. Astro tidies an address before
 * it picks a page, and the admin check below must never depend on how it does that, so an address that
 * could reach an admin page by any spelling is held to the admin rule. It is used only for that check,
 * which can only show the admin door more often.
 */
function plainPath(path: string): string {
  let p = path;
  for (let i = 0; i < 3; i++) {
    try {
      const d = decodeURIComponent(p);
      if (d === p) break;
      p = d;
    } catch {
      break;
    }
  }
  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  try {
    p = new URL(p, 'https://site.invalid').pathname;
  } catch {
    // An address the URL reader can't take is still checked as it stands.
  }
  return p.replace(/\/{2,}/g, '/').toLowerCase();
}

/**
 * Every page goes through here before anything is shown. Without a valid sign-in, any address
 * answers with only the sign-in form, so no schedule, place or name reaches a browser that hasn't
 * been let in. Signing in there goes back to the same address, which then shows the real page.
 */
export const onRequest = defineMiddleware(async (ctx, next) => {
  const url = ctx.url;
  // Answers made here carry the same headers as every page, so a browser keeps none of them, not even a
  // redirect. 308 keeps a form's method, where 301 would turn a sent form into a plain visit.
  // Over plain http a password, a personal link's code and the sign-in cookie would cross the network
  // unprotected, where anyone on the same Wi-Fi could read them, so every address goes to https first.
  // On the host's own domain, Cloudflare passes plain http visits through unless "Always Use HTTPS" is on.
  const protocol = LOCAL.includes(url.hostname) ? url.protocol : 'https:';
  const host = url.hostname.startsWith('www.') ? url.hostname.slice(4) : url.hostname;
  if (protocol !== url.protocol || host !== url.hostname) {
    return withHeaders(moved(`${protocol}//${host}${url.pathname}${url.search}`, 308), false);
  }

  // A form sent from another website (a trick page that posts to this one) is refused before it is read.
  // Astro's own check (astro.config.mjs) refuses such a form before this code runs, with a short answer of
  // its own that holds nothing private. Astro's looks only at bodies a form can send, so this one refuses
  // anything else sent from another site, like JSON, and that answer carries every header below. A
  // request with neither Sec-Fetch-Site nor Origin gets past both checks. That is a program, not a
  // browser, because current browsers send at least one of them with every form, and the sign-in cookies are
  // SameSite=Lax, so a browser doesn't attach them to another site's POST anyway.
  if (isForeignPost(ctx.request, url)) return withHeaders(new Response('This form can only be sent from this website.', { status: 403 }), false);

  let session: Session | null;
  try {
    await ensureSchema();
    session = await readSession(ctx.cookies, url);
  } catch (err) {
    // A personal link's address holds its code, and Cloudflare may store the address of a request with
    // each log line it writes. Its first step only shows a button and needs no data, so it still shows
    // when the database fails, and writes no log line. The button sends the code in the form, to an
    // address without it, and a failure there is logged as usual.
    if (LINK_STEP.test(url.pathname) && (ctx.request.method === 'GET' || ctx.request.method === 'HEAD')) {
      ctx.locals.session = null;
      return withHeaders(await next(), false);
    }
    if (await showWithoutDatabase(ctx, err)) return withHeaders(await next(), false);
    // Those pages, and the error page any other sign-in gets, offer Sign out, which only clears this
    // browser's cookie, so a guest on a borrowed device can still sign out while the database isn't answering.
    if (ctx.routePattern === '/sign-out' && ctx.request.method === 'POST') {
      ctx.locals.session = null;
      return withHeaders(await next(), false);
    }
    // Astro shows the error page next and sends it through here again. That page reads no data, so it
    // goes out with the same headers as every page instead of none.
    if (ctx.routePattern !== '/500') throw err;
    ctx.locals.session = null;
    return withHeaders(await next(), false);
  }
  ctx.locals.session = session;

  const plain = plainPath(url.pathname);
  // An address counts as open only when it reads as an open page both as sent and tidied up, so no
  // spelling can make another page look like one of them.
  const isOpen = OPEN.some((re) => re.test(url.pathname)) && OPEN.some((re) => re.test(plain));
  // The page Astro picked counts as well as the address, so an admin page reached by any spelling of
  // its address still needs an admin sign-in, whatever the address looks like.
  const adminRoute = isAdminPath(ctx.routePattern ?? '') && !/^\/admin\/sign-in\/?$/.test(ctx.routePattern);
  const isAdmin = adminRoute || (isAdminPath(plain) && !isOpen);
  const isGet = ctx.request.method === 'GET' || ctx.request.method === 'HEAD';
  ctx.locals.returnTo = safeReturnPath(url.pathname + url.search);

  let res: Response;
  if (!session && /^\/sign-in\/?$/.test(url.pathname) && isGet) {
    // Every address shows the form, so this older door just points home.
    return withHeaders(moved('/', 302), false);
  } else if (isAdmin && session?.r !== 'admin') {
    res = await next(`/admin/sign-in/?${IN_PLACE}`);
  } else if (!isOpen && !session) {
    // The form takes the place of the page at the same address, so the page itself is never sent.
    res = await next(`/sign-in/?${IN_PLACE}`);
  } else {
    try {
      res = await next();
    } catch (err) {
      // A sign-in checked against the key this copy read in the last minute needs no database, so a
      // database that stops answering shows up only once the page reads from it. The page is shown again
      // the way it would be a minute later, instead of the error page.
      if (!(await showWithoutDatabase(ctx, err))) throw err;
      return withHeaders(await next(), false);
    }
  }
  return withHeaders(res, !!session && url.pathname.startsWith('/photos/') && res.status === 200);
});

/**
 * Whether a page that failed may be shown again with only what the shared password opens, for a request
 * whose sign-in allows that while the database isn't answering. When it may, the request is set up for
 * that view and the failure is logged.
 */
async function showWithoutDatabase(ctx: APIContext, err: unknown): Promise<boolean> {
  const { url } = ctx;
  const page = !isSetupError(err) && (ctx.request.method === 'GET' || ctx.request.method === 'HEAD')
    && WITHOUT_DATABASE.includes(ctx.routePattern) && !isAdminPath(plainPath(url.pathname));
  const shared = page ? await sessionWithoutDatabase(ctx.cookies, url) : null;
  if (!shared) return false;
  const said = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(JSON.stringify({ page: hideLinkCodes(url.pathname), error: `Shown without the database: ${blankPrivate(hideLinkCodes(said.slice(0, 300)))}` }));
  ctx.locals.session = shared;
  ctx.locals.withoutDatabase = true;
  // The events read for the failed try are read again for this view.
  delete ctx.locals.visible;
  return true;
}

/** A redirect whose headers can still be added to, which a Response.redirect's can't. */
const moved = (to: string, status: number) => new Response(null, { status, headers: { Location: to } });

function withHeaders(res: Response, photo: boolean): Response {
  // No page should be kept by a browser or shared device, or found by a search engine. A photo a
  // signed-in browser has already loaded may be kept for an hour in that browser only, so pages open
  // quickly. A sign-in ended from elsewhere (Sign everyone out, a new link) can't reach that copy, so
  // the hour is as long as a photo outlives its sign-in. Signing out on the device itself asks the
  // browser to drop it at once. A photo address without a sign-in gets the sign-in form, which must
  // never be kept in the photo's place.
  res.headers.set('Cache-Control', photo ? 'private, max-age=3600' : 'no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  // Same-origin: the site's own forms carry its address, which the check above needs, and no
  // address here, such as a personal link, is ever sent to another website.
  res.headers.set('Referrer-Policy', 'same-origin');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Strict-Transport-Security', 'max-age=31536000');
  res.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'",
  );
  return res;
}
