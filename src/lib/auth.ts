import type { AstroCookies } from 'astro';
import { db, getSetting } from './db';
import { guestPassword, adminPassword } from './env';
import { GUEST_UNTIL } from './config';

/**
 * Sign-in for the whole site. A visitor holds one signed cookie that says which door they came in by:
 *   guest      the shared password (general view only)
 *   household  a personal link (that household's own view and RSVP)
 *   admin      the admin password (the hosts)
 * The cookie is HttpOnly, so page scripts never see it, and it is signed with a key the Worker
 * keeps in its own database, so no one can make one by hand.
 */
export type Role = 'guest' | 'household' | 'admin';
export interface Session { r: Role; h?: string; v: string; exp: number }

const ADMIN_HOURS = 12;
/** The admin password is the only lock on the guest list, so it has to be long. */
export const ADMIN_MIN_LENGTH = 12;

const enc = new TextEncoder();
/** The signing key as last read from D1. Only the finished key is kept, never a request still in flight. */
let cached: { raw: string; key: CryptoKey; at: number } | undefined;
/** How often a running copy of the site checks whether the key was replaced, as "Delete everything" does. */
const KEY_RECHECK_MS = 60_000;

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function randomToken(bytes = 16): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The signing key is made once and kept in D1, so it survives deploys and never sits in the code.
 * Each running copy of the site looks again every minute, so after "Delete everything" replaces
 * the key, every old cookie stops working within a minute everywhere.
 */
async function signingKey(): Promise<CryptoKey> {
  if (cached && Date.now() - cached.at < KEY_RECHECK_MS) return cached.key;
  let raw = await getSetting('signing_key');
  if (!raw) {
    await db().prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind('signing_key', randomToken(32)).run();
    raw = (await getSetting('signing_key'))!;
  }
  if (cached?.raw === raw) {
    cached.at = Date.now();
    return cached.key;
  }
  const key = await crypto.subtle.importKey('raw', fromB64url(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  cached = { raw, key, at: Date.now() };
  return key;
}

async function sign(payload: Session): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

async function verify(token: string | undefined): Promise<Session | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await signingKey(), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const s = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Session;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/**
 * A short fingerprint of each password goes into its cookies, so changing a password secret in
 * Cloudflare signs out everyone who came in with the old one. It is keyed with the signing key,
 * so a copied cookie can't be used to guess the password offline.
 */
async function passwordVersion(secret: string | undefined): Promise<string> {
  if (!secret) return '';
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), enc.encode(`pw:${secret}`)));
  return [...mac.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Compares a typed password with the secret without leaking how much of it matched.
 * The guest password forgives what phones do to typing. The admin password has to match exactly.
 */
export async function passwordMatches(typed: string, secret: string | undefined, kind: 'guest' | 'admin'): Promise<boolean> {
  if (!secret || !typed) return false;
  const norm = kind === 'guest' ? normalizePassword : (s: string) => s.normalize('NFKC');
  const t = norm(typed);
  const [a, b] = await Promise.all([sha256(`cmp:${t}`), sha256(`cmp:${norm(secret)}`)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0 && t.length > 0;
}

/**
 * Phones capitalize the first letter and turn hyphens into dashes, so a password is compared
 * without case, with every kind of dash as a hyphen and with spaces dropped.
 */
export function normalizePassword(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, '');
}

export function cookieName(url: URL): string {
  return url.protocol === 'https:' ? '__Host-site' : 'site';
}

export async function startSession(cookies: AstroCookies, url: URL, role: Role, householdId?: string, codeHash?: string) {
  const v =
    role === 'guest' ? await passwordVersion(guestPassword())
    : role === 'admin' ? await passwordVersion(adminPassword())
    : (codeHash ?? '').slice(0, 12);
  // After the events, a fresh sign-in still lasts two days, so photos and thank-yous can be shared.
  const exp = role === 'admin' ? Date.now() + ADMIN_HOURS * 3600_000 : Math.max(GUEST_UNTIL, Date.now() + 2 * 86400_000);
  cookies.set(cookieName(url), await sign({ r: role, h: householdId, v, exp }), {
    path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', expires: new Date(exp),
  });
}

/**
 * Browsers ignore any change to a __Host- cookie that isn't marked Secure, a removal included,
 * so signing out has to repeat the same attributes the cookie was set with.
 */
export function endSession(cookies: AstroCookies, url: URL) {
  cookies.delete(cookieName(url), { path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax' });
}

/** Reads the cookie and checks it is still good: right password, or a household link not replaced since. */
export async function readSession(cookies: AstroCookies, url: URL): Promise<Session | null> {
  const s = await verify(cookies.get(cookieName(url))?.value);
  if (!s) return null;
  if (s.r === 'guest') return s.v && s.v === (await passwordVersion(guestPassword())) ? s : null;
  if (s.r === 'admin') return s.v && s.v === (await passwordVersion(adminPassword())) ? s : null;
  if (s.r === 'household' && s.h) {
    const row = await db().prepare("SELECT code_hash FROM households WHERE id = ? AND status = 'invited'").bind(s.h).first<{ code_hash: string | null }>();
    return row?.code_hash && row.code_hash.slice(0, 12) === s.v ? s : null;
  }
  return null;
}

/**
 * Daily caps on password and link tries, kept in D1. Cloudflare's own rate limiter is only
 * approximate, and a guessed password would open the whole general view.
 * Only wrong tries count, so a crowd on one venue or hotel Wi-Fi signing in correctly is never
 * locked out on the day.
 */
const today = () => new Date().toISOString().slice(0, 10);

export async function underLimit(bucket: string, perDay: number): Promise<boolean> {
  const row = await db().prepare('SELECT count FROM attempts WHERE bucket = ? AND day = ?').bind(await resolveBucket(bucket), today()).first<{ count: number }>();
  return (row?.count ?? 0) < perDay;
}

/** Counts one try against each bucket, and clears out days that no longer matter. */
export async function countTry(...buckets: string[]): Promise<void> {
  const d = db();
  const day = today();
  const old = new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);
  const resolved = await Promise.all(buckets.map(resolveBucket));
  await d.batch([
    ...resolved.map((b) =>
      d.prepare('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, 1) ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1').bind(b, day),
    ),
    d.prepare('DELETE FROM attempts WHERE day < ?').bind(old),
  ]);
}

/**
 * The admin password is the only lock on the admin page, so it gets a tighter cap per visitor and
 * a cap across everyone. Someone rotating through many addresses still runs out for the day.
 */
export const ADMIN_PER_VISITOR = 10;
export const ADMIN_ALL_BUCKET = 'admin-pw:all';
export const ADMIN_ALL_PER_DAY = 200;

/**
 * The cap across everyone is kept per admin password. If strangers use it up to lock the hosts
 * out, changing ADMIN_PASSWORD in Cloudflare starts a fresh count straight away.
 */
async function resolveBucket(bucket: string): Promise<string> {
  return bucket === ADMIN_ALL_BUCKET ? `${bucket}:${await passwordVersion(adminPassword())}` : bucket;
}

export async function adminTriesLeft(adminBucket: string): Promise<boolean> {
  const [mine, all] = await Promise.all([underLimit(adminBucket, ADMIN_PER_VISITOR), underLimit(ADMIN_ALL_BUCKET, ADMIN_ALL_PER_DAY)]);
  return mine && all;
}

/**
 * One visitor's bucket. IPv6 addresses are grouped by their /64 network, because one home or
 * server is handed a whole /64 and could otherwise get a fresh limit for every address in it.
 */
export async function clientBucket(request: Request, kind: string): Promise<string> {
  const ip = ipNetwork(request.headers.get('cf-connecting-ip') ?? 'local');
  // Keyed with the site's signing key, so the stored value can't be turned back into an address.
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), enc.encode(`ip:${ip}`)));
  return `${kind}:${b64url(mac.slice(0, 12))}`;
}

function ipNetwork(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return `${full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/**
 * Where to send someone after they sign in. Only a page on this site counts, so a crafted link
 * can't use the sign-in form to bounce a guest to another website.
 */
export function safeReturnPath(raw: string | null | undefined): string {
  const path = String(raw ?? '');
  if (!path.startsWith('/') || path.startsWith('//') || /[\\\s]/.test(path) || path.length > 300) return '/';
  if (/^\/(sign-in|sign-out|invitation|lost-link)(\/|$)/.test(path)) return '/';
  return path;
}
