import type { AstroCookies } from 'astro';
import { db, getSetting } from './db';
import { guestPassword, adminPassword, isDemo, normalizePassword } from './env';
import { GUEST_UNTIL } from './config';

export { normalizePassword };

/**
 * Sign-in for the whole site. A visitor holds one signed cookie that says which door they came in by:
 *   guest      the shared password (general view only)
 *   household  a personal link (that household's own view and RSVP)
 *   admin      the admin password (the hosts)
 * The cookie is HttpOnly, so page scripts never see it, and it is signed with a key the Worker
 * keeps in its own database, so no one can make one by hand. Anyone with a copy of that database has
 * the key too, and with it could make a cookie for any household, so a copy has to be guarded like
 * the passwords.
 */
export type Role = 'guest' | 'household' | 'admin';
/** `i` is a random id for one shared-password sign-in, so replies can be capped per sign-in as well as per address. */
export interface Session { r: Role; h?: string; v: string; exp: number; i?: string }

const ADMIN_HOURS = 12;
/**
 * How long a sign-in is remembered after it runs out. Its cookie stays in the browser this long past
 * the sign-in's end, so the doors can let that browser past the caps across everyone. It opens nothing:
 * every page checks the sign-in's own end.
 */
const REMEMBERED_DAYS = 2;
/** The admin password is the only lock on the guest list, so it has to be long. */
export const ADMIN_MIN_LENGTH = 16;

const enc = new TextEncoder();
/** The signing key as last read from D1. Only the finished key is kept, never a request still in flight. */
let cached: { raw: string; key: CryptoKey; at: number } | undefined;
/** How often a running copy of the site checks whether the key was replaced, as "Delete everything" does. */
const KEY_RECHECK_MS = 60_000;
/**
 * A cookie that doesn't match the key makes this copy read the key again, in case another copy just
 * replaced it. It waits this long after its last read, so a script sending made-up cookies costs at most
 * one database read every few seconds instead of one for every request.
 */
const KEY_MISS_RECHECK_MS = 5_000;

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
 * Each running copy of the site looks again every minute, so after "Sign everyone out" or
 * "Delete everything" replaces the key, every old cookie stops working within a minute everywhere.
 * `fresh` skips the saved copy and reads the database.
 */
async function signingKey(fresh = false): Promise<CryptoKey> {
  if (!fresh && cached && Date.now() - cached.at < KEY_RECHECK_MS) return cached.key;
  const raw = await storedKey('signing_key');
  if (cached?.raw === raw) {
    cached.at = Date.now();
    return cached.key;
  }
  const key = await hmacKey(raw);
  cached = { raw, key, at: Date.now() };
  return key;
}

/** A random key kept in settings, made the first time it is needed. */
async function storedKey(name: string): Promise<string> {
  const raw = await getSetting(name);
  if (raw) return raw;
  await db().prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(name, randomToken(32)).run();
  return (await getSetting(name))!;
}

const hmacKey = (raw: string) => crypto.subtle.importKey('raw', fromB64url(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/**
 * The key that visitors' count names are made with. It is kept apart from the signing key and never
 * replaced, so "Sign everyone out" doesn't move every visitor's count to a new name, which would start
 * their count afresh and, for a minute while running copies disagree on the key, split it in two.
 */
let countKey: CryptoKey | undefined;
async function bucketKey(): Promise<CryptoKey> {
  countKey ??= await hmacKey(await storedKey('bucket_key'));
  return countKey;
}

/**
 * Writes a new signing key at once, which ends every sign-in, and makes this running copy use it
 * straight away. Other running copies keep accepting old cookies until their next look, within a
 * minute, but accept cookies made with the new key within a few seconds, because a cookie that
 * doesn't match makes them read the key again (see `readToken`).
 */
export async function replaceSigningKey(): Promise<void> {
  await db().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind('signing_key', randomToken(32)).run();
  await signingKey(true);
}

async function sign(payload: Session): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** Whether a cookie's signature was made with `key`. A signature that isn't even readable wasn't. */
async function macMatches(key: CryptoKey, body: string, sig: string): Promise<boolean> {
  try {
    return await crypto.subtle.verify('HMAC', key, fromB64url(sig), enc.encode(body));
  } catch {
    return false;
  }
}

function parsed(body: string): Session | null {
  try {
    return JSON.parse(new TextDecoder().decode(fromB64url(body))) as Session;
  } catch {
    return null;
  }
}

/**
 * A cookie this site made with its current key, whether or not it has run out. A database that doesn't
 * answer while the key is read fails the page rather than counting as a wrong cookie, which would show a
 * signed-in guest the sign-in form, and the shared details could never be shown (middleware.ts).
 */
async function readToken(token: string | undefined): Promise<Session | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (await macMatches(await signingKey(), body, sig)) return parsed(body);
  // Another running copy may have just replaced the key, so a cookie it made is checked once more
  // against the key as the database has it now, instead of being turned away for up to a minute.
  // Only a cookie that reads as a sign-in still running is worth that, and not twice in a few seconds.
  const s = parsed(body);
  const live = s && typeof s === 'object' && ['guest', 'household', 'admin'].includes(s.r) && typeof s.exp === 'number' && s.exp > Date.now();
  if (!live || (cached && Date.now() - cached.at < KEY_MISS_RECHECK_MS)) return null;
  return (await macMatches(await signingKey(true), body, sig)) ? s : null;
}

async function verify(token: string | undefined): Promise<Session | null> {
  const s = await readToken(token);
  return s && s.exp > Date.now() ? s : null;
}

/** The sign-in cookie a request carries, if this site made it with its current key, even one that has run out. */
async function heldSignIn(request: Request): Promise<Session | null> {
  const name = `${cookieName(new URL(request.url))}=`;
  const raw = (request.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(name));
  return readToken(raw?.slice(name.length));
}

/**
 * A held sign-in that would still let its visitor in if it hadn't run out: made with today's password,
 * or with a household link that is still the household's own, and ended no more than two days ago.
 * One from an old password, a replaced link or a removed household doesn't count, so the person it was
 * meant to shut out gets no special room.
 */
async function knownSignIn(request: Request): Promise<Session | null> {
  const s = await heldSignIn(request);
  return s && s.exp + REMEMBERED_DAYS * 86400_000 > Date.now() && (await stillCurrent(s)) ? s : null;
}

/**
 * A sign-in the request carries that is still running, by the shared password or as a host. Whoever
 * holds one already has the guest password or something better, so a try at the guest door costs nothing.
 */
async function signedInWithPassword(request: Request): Promise<Session | null> {
  const s = await heldSignIn(request);
  return s && (s.r === 'guest' || s.r === 'admin') && s.exp > Date.now() && (await stillCurrent(s)) ? s : null;
}

/**
 * A short fingerprint of each password goes into its cookies, so changing a password secret in
 * Cloudflare signs out everyone who came in with the old one. It is keyed with the signing key,
 * so a copied cookie alone can't be used to guess the password offline. Together with a copy of the
 * database, which holds the key, it could.
 */
async function passwordVersion(secret: string | undefined): Promise<string> {
  if (!secret) return '';
  return versionWith(await signingKey(), secret);
}

async function versionWith(key: CryptoKey, secret: string): Promise<string> {
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`pw:${secret}`)));
  return [...mac.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * How long a running copy of the site trusts the signing key it last read once the database stops
 * answering. "Sign everyone out" made from another copy reaches this one only when it reads the key
 * again, so an old cookie could otherwise open the shared details here for a whole outage.
 */
const KEY_OUTAGE_MS = 6 * 3600_000;

/**
 * The sign-in a request carries, checked without the database, for the few pages that still show,
 * with only what the shared password opens, while the database isn't answering. Only the signing key
 * this running copy of the site read in the last six hours can check a cookie, so a copy that has just
 * started lets no one in this way. A shared-password or host sign-in must still have been made with
 * today's password, which the Worker's own settings hold, and a site with no shared password opens
 * nothing this way. A personal link sign-in never gets in this way. Which events a household is invited
 * to, and whether its link was replaced or the household removed, live only in the database, and the
 * shared view would show it events it isn't invited to and leave out its own, so it gets the error page,
 * which points to the invitation. Every page checks the sign-in in full again once the database answers,
 * so a lock-out made meanwhile still holds.
 */
export async function sessionWithoutDatabase(cookies: AstroCookies, url: URL): Promise<Session | null> {
  const key = cached && Date.now() - cached.at < KEY_OUTAGE_MS ? cached.key : undefined;
  const shared = guestPassword();
  const token = cookies.get(cookieName(url))?.value;
  if (!key || !shared || !token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const s = (await macMatches(key, body, sig)) ? parsed(body) : null;
  if (!s || typeof s !== 'object' || typeof s.exp !== 'number' || s.exp <= Date.now()) return null;
  const admin = adminPassword();
  const allowed =
    s.r === 'guest' ? !!s.v && s.v === (await versionWith(key, shared))
    : s.r === 'admin' && !!admin && !!s.v && s.v === (await versionWith(key, admin));
  if (!allowed) return null;
  // A shared-password sign-in keeps its id, so the reply note its browser holds still reads as its own.
  return { r: 'guest', v: '', exp: s.exp, ...(s.r === 'guest' && typeof s.i === 'string' ? { i: s.i } : {}) };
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

export function cookieName(url: URL): string {
  return url.protocol === 'https:' ? '__Host-site' : 'site';
}

/**
 * `signInId` keeps the id of a shared-password sign-in the browser already holds, so signing in again
 * from it doesn't start a fresh count of its replies.
 */
export async function startSession(cookies: AstroCookies, url: URL, role: Role, householdId?: string, codeHash?: string, signInId?: string) {
  // Read fresh, so a sign-in made just after the key was replaced uses the new key and lasts.
  await signingKey(true);
  const v =
    role === 'guest' ? await passwordVersion(guestPassword())
    : role === 'admin' ? await passwordVersion(adminPassword())
    : (codeHash ?? '').slice(0, 12);
  // After the events, a fresh sign-in still lasts two days, so photos and thank-yous can be shared.
  const exp = role === 'admin' ? Date.now() + ADMIN_HOURS * 3600_000 : Math.max(GUEST_UNTIL, Date.now() + 2 * 86400_000);
  const id = role === 'guest' ? { i: signInId ?? randomToken(9) } : {};
  cookies.set(cookieName(url), await sign({ r: role, h: householdId, v, exp, ...id }), {
    path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', expires: new Date(exp + REMEMBERED_DAYS * 86400_000),
  });
}

const REPLY_NOTES = ['saved', 'sent', 'replied'];
/**
 * Browsers ignore any change to a __Host- cookie that isn't marked Secure, a removal included,
 * so signing out has to repeat the same attributes the cookie was set with.
 */
export function endSession(cookies: AstroCookies, url: URL) {
  const options = { path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax' as const };
  cookies.delete(cookieName(url), options);
  // The notes a reply leaves in the browser (rsvp.astro, repliedNote in rsvp.ts) go with the sign-in, so the
  // next person to sign in on a shared device never sees what the last one sent.
  for (const note of REPLY_NOTES) cookies.delete(url.protocol === 'https:' ? `__Host-${note}` : note, options);
}

/**
 * Whether this browser holds a household sign-in this site made, not yet run out, that no longer lets it in
 * because the household's link was replaced or the household was taken off the guest list. Only a browser
 * that opened the link holds one, so the door can say why without telling anyone else anything.
 */
export async function endedLinkSignIn(cookies: AstroCookies, url: URL): Promise<boolean> {
  try {
    return (await verify(cookies.get(cookieName(url))?.value))?.r === 'household';
  } catch {
    return false;
  }
}

/**
 * A note that lasts a minute, set when this browser signs out, so the door it lands on can say so.
 * It holds nothing but its name.
 */
export function signedOutNote(url: URL) {
  return {
    name: url.protocol === 'https:' ? '__Host-signed-out' : 'signed-out',
    options: { path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax' as const },
  };
}

/**
 * Reads the cookie and checks it is still good: right password, or a household link not replaced since.
 * A household whose id an import changed keeps its link, so its sign-in follows the link to the new id,
 * and the browser gets a cookie with that id, lasting no longer than the old one.
 */
export async function readSession(cookies: AstroCookies, url: URL): Promise<Session | null> {
  const s = await verify(cookies.get(cookieName(url))?.value);
  if (!s) return null;
  if (await stillCurrent(s)) return s;
  const moved = await renamedHousehold(s);
  if (!moved) return null;
  const followed = { ...s, h: moved };
  cookies.set(cookieName(url), await sign(followed), {
    path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', expires: new Date(s.exp + REMEMBERED_DAYS * 86400_000),
  });
  return followed;
}

/**
 * The household that holds the link a household sign-in was made with, when that is no longer the
 * household id in the cookie. Only an import's id change moves a link to another id: a new link, a
 * removal or an erase gives the household no link with that fingerprint, so its sign-in still ends.
 * The cookie keeps the first 12 characters of the link's fingerprint, and the cookie is signed, so no one
 * can pick them. Only a single match counts, in case two fingerprints ever start the same way.
 */
async function renamedHousehold(s: Session): Promise<string | null> {
  if (s.r !== 'household' || !s.h || !/^[0-9a-f]{12}$/.test(s.v)) return null;
  // Fingerprints are written in 0-9 and a-f, so every one that starts with these 12 sorts between the two bounds.
  const { results } = await db().prepare("SELECT id FROM households WHERE code_hash >= ? AND code_hash < ? AND status = 'invited' LIMIT 2")
    .bind(s.v, `${s.v}g`).all<{ id: string }>();
  return results.length === 1 && results[0].id !== s.h ? results[0].id : null;
}

async function stillCurrent(s: Session): Promise<boolean> {
  if (s.r === 'guest') return !!s.v && s.v === (await passwordVersion(guestPassword()));
  if (s.r === 'admin') return !!s.v && s.v === (await passwordVersion(adminPassword()));
  if (s.r === 'household' && s.h) {
    const row = await db().prepare("SELECT code_hash FROM households WHERE id = ? AND status = 'invited'").bind(s.h).first<{ code_hash: string | null }>();
    return !!row?.code_hash && row.code_hash.slice(0, 12) === s.v;
  }
  return false;
}

/**
 * Caps on password and link tries, kept in D1, because a guessed password would open the whole
 * general view. A try is counted on all of its caps in one database step, before the password is
 * compared, and only when every cap still has room. So a burst sent at the same moment can't slip
 * past a cap, and a refused try writes nothing, so a flood of them can't use up the database's free
 * daily writes. A right password or a reply that wasn't saved gives its try back, so only wrong
 * tries use up a cap. Right passwords have a daily cap of their own instead (see `guestTry`), and a
 * browser that is already signed in counts nothing, so a loop of right passwords stops writing too.
 * Each visitor has a cap for ten minutes and a higher one for the day, which
 * turns over at midnight UTC. So one person typing wrong
 * passwords on a shared network holds everyone there up for minutes, and only one who keeps at it for
 * hours holds them up until the day turns over. Password caps shared by everyone last ten minutes, so
 * a stranger can't use one up to keep people out for the rest of the day.
 */
const WINDOW_MINUTES = 10;
const now = () => new Date(Date.now());
const today = () => now().toISOString().slice(0, 10);
/** The ten-minute block a time falls in, written like "2026-05-01T14:30" so old blocks sort before an old day. */
const windowOf = (t: Date) => {
  t.setUTCMinutes(Math.floor(t.getUTCMinutes() / WINDOW_MINUTES) * WINDOW_MINUTES, 0, 0);
  return t.toISOString().slice(0, 16);
};
const thisWindow = () => windowOf(now());

/**
 * One cap. `perDay` counts for the day, `perWindow` for a ten-minute block. `siteWide` marks a cap
 * shared by more than one visitor, across everyone or across a whole IPv6 /48, so a refusal says that
 * other people's tries filled it rather than this connection's own.
 */
export interface Limit { bucket: string; perDay?: number; perWindow?: number; siteWide?: boolean }

export interface Try {
  /** False when a cap is used up. The password or link must not be checked then. */
  allowed: boolean;
  /**
   * Set on a refused try: whether a cap shared by everyone refused it, and whether it lifts within minutes.
   * `crowded` means no cap was full a moment later, so other tries still being checked held the room.
   */
  refused?: { siteWide: boolean; soon: boolean; crowded?: boolean };
  /** Set on a refused try: minutes until the cap that refused it starts counting again. */
  minutesLeft?: number;
  /** Takes a checked try back off every count it was added to. Safe to call more than once. */
  giveBack(): Promise<void>;
  /**
   * For a wrong password at the guest door: takes the try back off the busy network's cap, which is there
   * only to hold down right sign-ins (see `guestTry`). Every other count keeps it.
   */
  wrongPassword?(): Promise<void>;
  /** Set on a counted try: the count name and block or day of each cap it was added to, in the order of the caps. */
  counted?: { bucket: string; slot: string }[];
  /**
   * Set by `guestTry` when the try took one of a busy network's places in this ten-minute block, which
   * lets a right password in after the network's day of fresh sign-ins (see `guestSignedIn`).
   */
  busy?: boolean;
}

const nothing = async () => {};
/** The day each running copy of the site last cleared out old counts. */
let cleaned = '';

/**
 * Clears every count more than three days old, at most once a day in each running copy, so the
 * table strangers fill with wrong tries stays small and reading it stays cheap.
 */
export async function clearOldCounts(): Promise<void> {
  const day = today();
  if (cleaned === day) return;
  cleaned = day;
  await db().prepare('DELETE FROM attempts WHERE day < ?').bind(new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10)).run();
}

/** Minutes until a cap's count starts again: the end of this ten-minute block, or midnight UTC. */
function minutesLeft(l: Limit): number {
  const t = now();
  const end = l.perWindow
    ? new Date(`${thisWindow()}:00Z`).getTime() + WINDOW_MINUTES * 60_000
    : Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1);
  return Math.max(1, Math.ceil((end - t.getTime()) / 60_000));
}

/**
 * The demo counts nothing. Its passwords and links are published, so there is nothing to guess, and
 * a count would only spend the free daily writes a stranger could use up.
 */
export async function takeTry(limits: Limit[]): Promise<Try> {
  const d = db();
  if (isDemo() || !limits.length) return { allowed: true, giveBack: nothing };
  const day = today();
  const slots = limits.map((l) => (l.perWindow ? thisWindow() : day));
  const keys = await Promise.all(limits.map((l) => resolveBucket(l.bucket)));
  const cap = (l: Limit) => l.perWindow ?? l.perDay ?? Number.MAX_SAFE_INTEGER;
  const refuse = (i: number): Try => ({
    allowed: false,
    refused: { siteWide: !!limits[i].siteWide, soon: !!limits[i].perWindow },
    minutesLeft: minutesLeft(limits[i]),
    giveBack: nothing,
  });
  // Only reads. When more than one cap is full, the visitor hears about the one that lasts longest.
  const fullest = async (): Promise<number> => {
    const seen = await d.batch(keys.map((b, i) => d.prepare('SELECT count FROM attempts WHERE bucket = ? AND day = ?').bind(b, slots[i])));
    const full = limits.map((l, i) => ((seen[i].results[0] as { count: number } | undefined)?.count ?? 0) >= cap(l));
    return full.reduce((best, f, i) => (f && (best < 0 || minutesLeft(limits[i]) > minutesLeft(limits[best])) ? i : best), -1);
  };

  // SQLite works out every row to add before it adds any, so either every cap counts this try or none does.
  const take = () => d.prepare(
    `WITH t(b, s, c) AS (VALUES ${limits.map(() => '(?, ?, ?)').join(', ')})
     INSERT INTO attempts (bucket, day, count) SELECT b, s, 1 FROM t
     WHERE NOT EXISTS (SELECT 1 FROM attempts a JOIN t u ON a.bucket = u.b AND a.day = u.s WHERE a.count >= u.c)
     ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1 RETURNING count`,
  ).bind(...limits.flatMap((l, i) => [keys[i], slots[i], cap(l)])).all();
  let counted = await take();
  if (counted.results.length < limits.length) {
    // Tries sent at the same moment each hold a place until their password is compared, and a right one
    // gives it back. So a cap that no longer reads full was full only for that moment, and one more go
    // usually finds room. A refused go writes nothing.
    let full = await fullest();
    if (full < 0) {
      counted = await take();
      if (counted.results.length < limits.length) full = await fullest();
    }
    if (counted.results.length < limits.length) {
      return full >= 0 ? refuse(full) : { allowed: false, refused: { siteWide: true, soon: true, crowded: true }, minutesLeft: 1, giveBack: nothing };
    }
  }

  await clearOldCounts();
  let given = false;
  const giveBack = async () => {
    if (given) return;
    given = true;
    await d.batch(keys.map((b, i) => d.prepare('UPDATE attempts SET count = count - 1 WHERE bucket = ? AND day = ? AND count > 0').bind(b, slots[i])));
  };
  return { allowed: true, giveBack, counted: keys.map((bucket, i) => ({ bucket, slot: slots[i] })) };
}

/**
 * The admin password is the only lock on the admin page, so it gets a tighter cap per visitor and
 * a cap across everyone in ten-minute blocks. With a password of 16 or more characters, about 7,000
 * guesses a day from any number of addresses gets nowhere.
 * One IPv6 /48 holds 65,536 /64s, each counted as its own visitor, so a /48 as a whole may add only
 * a fifth of the cap across everyone. Even so, five IPv4 addresses or five /48s are enough to fill it,
 * and one person on a shared network, such as a venue's Wi-Fi, can fill that network's own cap.
 * So a browser or network that signed in as admin with the current password in the last two days
 * skips the cap across everyone, and a browser holding a host device mark (`setHostMark`) skips the
 * caps per visitor too. That browser gets caps of its own, the same size as a visitor's, which no one
 * else's tries can fill. Earning either needs the password. Changing ADMIN_PASSWORD starts a fresh
 * count at once and voids every device mark.
 */
/** Wrong admin passwords one visitor may send in ten minutes. */
export const ADMIN_PER_VISITOR = 10;
/** Wrong admin passwords one visitor may send in a day. */
export const ADMIN_PER_VISITOR_DAY = 50;
export const ADMIN_ALL_PER_WINDOW = 50;
/** Wrong admin passwords one IPv6 /48 may add to the cap across everyone in ten minutes. */
export const ADMIN_PER_NETWORK = 10;

export async function adminTry(request: Request): Promise<Try> {
  if (isDemo()) return takeTry([]);
  const mark = await hostMark(request);
  if (mark) {
    const device = `admin-mark:${mark}`;
    return takeTry([{ bucket: device, perWindow: ADMIN_PER_VISITOR }, { bucket: device, perDay: ADMIN_PER_VISITOR_DAY }]);
  }
  const visitor = await clientBucket(request, 'admin-pw');
  const own: Limit[] = [{ bucket: visitor, perWindow: ADMIN_PER_VISITOR }, { bucket: visitor, perDay: ADMIN_PER_VISITOR_DAY }];
  if (await adminKnown(request)) return takeTry(own);
  return takeTry([
    ...own,
    ...(await networkLimits(request, 'admin-net', ADMIN_PER_NETWORK)),
    { bucket: 'admin-pw:all', perWindow: ADMIN_ALL_PER_WINDOW, siteWide: true },
  ]);
}

async function adminKnown(request: Request): Promise<boolean> {
  if ((await knownSignIn(request))?.r === 'admin') return true;
  const since = new Date(Date.now() - REMEMBERED_DAYS * 86400_000).toISOString().slice(0, 10);
  const row = await db().prepare('SELECT count FROM attempts WHERE bucket = ? AND day >= ? LIMIT 1')
    .bind(await resolveBucket(await clientBucket(request, 'admin-ok')), since).first();
  return !!row;
}

/**
 * Notes a right admin password from this visitor's network, so strangers can't lock it out. The demo
 * has no caps to skip, so it keeps no note.
 */
export async function adminSignedIn(request: Request): Promise<void> {
  if (isDemo()) return;
  await db().prepare('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, 1) ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1')
    .bind(await resolveBucket(await clientBucket(request, 'admin-ok')), today()).run();
}

/**
 * The host device mark: a cookie set on a browser where the admin password worked, lasting until two
 * weeks after the last event (or 30 days, if that is later). It opens nothing. It only lets that
 * browser's admin tries be counted on their own, so strangers on the same network, or anywhere, can't
 * lock the host out on the day. It is signed with the key that "Sign everyone out" leaves alone, so
 * signing everyone out keeps it, and it carries a fingerprint of the admin password, so changing
 * ADMIN_PASSWORD voids it. Signing out leaves it too, because it holds no sign-in.
 */
const HOST_MARK_MIN_DAYS = 30;
const hostMarkName = (url: URL) => (url.protocol === 'https:' ? '__Host-host-device' : 'host-device');

async function hostMarkSignature(id: string, exp: number): Promise<string> {
  const mark = await secretMark(adminPassword());
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await bucketKey(), enc.encode(`host:${id}.${exp}:${mark}`)));
  return b64url(mac);
}

export async function setHostMark(cookies: AstroCookies, url: URL): Promise<void> {
  if (isDemo() || !adminPassword()) return;
  const id = randomToken(12);
  const exp = Math.max(GUEST_UNTIL, Date.now() + HOST_MARK_MIN_DAYS * 86400_000);
  cookies.set(hostMarkName(url), `${id}.${exp}.${await hostMarkSignature(id, exp)}`, {
    path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', expires: new Date(exp),
  });
}

/** The id of a host device mark the request carries, if it is this site's, made with today's admin password and not run out. */
async function hostMark(request: Request): Promise<string | null> {
  if (!adminPassword()) return null;
  const name = `${hostMarkName(new URL(request.url))}=`;
  const raw = (request.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(name))?.slice(name.length);
  const [id, expText, sig] = (raw ?? '').split('.');
  const exp = Number(expText);
  if (!id || !sig || !Number.isFinite(exp) || exp <= Date.now()) return null;
  const want = await hostMarkSignature(id, exp);
  let diff = want.length ^ sig.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? id : null;
}

/**
 * The guest password has a cap per visitor and a cap across everyone. Without the second, someone
 * with many addresses could make a million guesses a day.
 * The cap across everyone counts wrong tries in ten-minute blocks, not for the day, so a stranger
 * who uses it up keeps new guests out for minutes at a time, for as long as they keep at it. A network
 * where someone signed in with the current password today skips it altogether, and so does a browser
 * whose shared-password or admin sign-in would still let it in. A household's link doesn't count here,
 * because it says nothing of the password. So guests on a network that has already got in,
 * such as the venue's, and guests coming back, can't be locked out by strangers. Earning either needs
 * the current password, which a stranger doesn't have.
 * When a visitor gets the password right, the wrong tries that same visitor added to the cap across
 * everyone and to its /48's count in this ten-minute block come back off them, so a crowd typing a
 * printed password, where many mistype once and then get it right, doesn't fill the cap for those still
 * arriving. Only tries the visitor added are taken off, never anyone else's, so a stranger, who never
 * gets the password right, is held to the cap exactly as before.
 * 30 wrong tries in ten minutes is plenty of room for a crowd's typos. It still limits a stranger
 * to about 4,300 guesses a day across the addresses no guest has signed in from today, and each
 * address to 100, which is far too few to stumble on three ordinary words in the months before an
 * event. An address a guest signed in from today, such as a phone carrier's shared address, a hotel's
 * or a venue's, skips the cap across everyone, and its own room grows with each sign-in up to 300
 * wrong tries a day, so a stranger who shares one gets those on top of the 4,300. A guest password
 * built from the names on the invitation is easier to guess than that, and no cap can make up for it.
 * One IPv6 /48 may add only a third of the cap across everyone, so one machine handed a /48 can't
 * fill it alone by moving through its /64s.
 */
/** Wrong guest passwords one visitor may send in ten minutes, before any right ones add room. */
export const GUEST_PER_VISITOR = 10;
/** Wrong guest passwords one visitor may send in a day, before any right ones add room. */
export const GUEST_PER_VISITOR_DAY = 100;
export const GUEST_ALL_PER_WINDOW = 30;
/** Wrong guest passwords one IPv6 /48 may add to the cap across everyone in ten minutes. */
export const GUEST_PER_NETWORK = 10;
/**
 * Guests on one venue, hotel or phone network share an address. Each right sign-in today from the same
 * visitor, one IPv4 address or one IPv6 /64, gives that visitor a little more room for typos, in ten
 * minutes and in the day, up to a limit. Sign-ins elsewhere in the same /48 don't add to it. A
 * stranger can't earn that room without the password, and one prankster using up a network's tries
 * before anyone signs in still holds it up, so the message points guests to their personal links.
 */
const GUEST_ROOM_PER_SIGN_IN = 3;
const GUEST_PER_VISITOR_MOST = 60;
const GUEST_PER_VISITOR_DAY_MOST = 300;
/**
 * Right guest passwords from browsers not already signed in, in a day: one IPv6 /64 may send
 * `GUEST_SIGN_INS_PER_VISITOR_DAY`, and one shared network, an IPv6 /48 or an IPv4 address,
 * `GUEST_SIGN_INS_PER_NETWORK_DAY` before it is held to `GUEST_SIGN_INS_PER_BUSY_NETWORK`. Each one
 * writes a few rows, so without these someone with the password could sign in over and over until the
 * database's free daily writes ran out. A browser that is already signed in counts nothing, so guests
 * coming back never reach them. An IPv6 /64 is usually one home or phone. One IPv4 address can be a
 * whole venue's or hotel's Wi-Fi, or a phone carrier's customers across a town, so it is counted like
 * a /48.
 */
export const GUEST_SIGN_INS_PER_VISITOR_DAY = 100;
export const GUEST_SIGN_INS_PER_NETWORK_DAY = 300;
/**
 * Once a network has had its day's fresh sign-ins, its browsers that aren't signed in yet still get this
 * many sign-ins in each ten minutes, so one person who filled the day's count by clearing cookies over
 * and over can't keep the rest of a venue's Wi-Fi or a phone carrier's /48 out until midnight UTC, and
 * the guests at a big event who arrive after the day's count is full still get in, a few at a time.
 * A try holds a place from
 * before its password is compared, so a burst can't get past, and a right password keeps it, so the writes
 * stay small however many /64s someone with the password moves through. A wrong password gives its place
 * back once it is compared (`wrongPassword`), because the other caps already hold down guessing, and a
 * stranger on the /48 with no password could otherwise fill these places every ten minutes and keep its
 * guests out. Someone with the password can still use them up, a few every ten minutes, from new /64s.
 * Personal links are never counted here.
 */
export const GUEST_SIGN_INS_PER_BUSY_NETWORK = 5;

/** Today's right sign-ins from this visitor and from its network, only read. An IPv4 address is both. */
async function signInsToday(request: Request): Promise<[number, number]> {
  const d = db();
  const day = today();
  const buckets = [await resolveBucket(await clientBucket(request, 'guest-ok'))];
  if (onIpv6(request)) buckets.push(await resolveBucket(await clientBucket(request, 'guest-oknet', 48)));
  const seen = await d.batch(buckets.map((b) => d.prepare('SELECT count FROM attempts WHERE bucket = ? AND day = ?').bind(b, day)));
  const n = (i: number) => (seen[i]?.results[0] as { count: number } | undefined)?.count ?? 0;
  return [n(0), onIpv6(request) ? n(1) : n(0)];
}

export async function guestTry(request: Request): Promise<Try> {
  if (isDemo()) return takeTry([]);
  if (await signedInWithPassword(request)) return takeTry([]);
  const [rights, networkRights] = await signInsToday(request);
  // Only someone who has the password fills this, so refusing before the compare tells no one anything.
  // An IPv4 address is a network, which is held to a few sign-ins every ten minutes instead.
  if (onIpv6(request) && rights >= GUEST_SIGN_INS_PER_VISITOR_DAY) return signInsUsedUp();
  const room = (base: number, most: number) => Math.min(most, base + GUEST_ROOM_PER_SIGN_IN * rights);
  const visitor = await clientBucket(request, 'guest-pw');
  const busy = networkRights >= GUEST_SIGN_INS_PER_NETWORK_DAY;
  const own: Limit[] = [
    { bucket: visitor, perWindow: room(GUEST_PER_VISITOR, GUEST_PER_VISITOR_MOST) },
    { bucket: visitor, perDay: room(GUEST_PER_VISITOR_DAY, GUEST_PER_VISITOR_DAY_MOST) },
    ...(busy ? [{ bucket: await clientBucket(request, 'guest-busy', 48), perWindow: GUEST_SIGN_INS_PER_BUSY_NETWORK, siteWide: true }] : []),
  ];
  const added = await addedByVisitor(request);
  // A household's link doesn't earn this. It says nothing of the password, so a forwarded link
  // mustn't let many addresses guess it past the cap across everyone.
  const known = await knownSignIn(request);
  const attempt = rights > 0 || known?.r === 'guest' || known?.r === 'admin'
    ? await takeTry(own)
    : await takeTry([
      ...own,
      ...(await networkLimits(request, 'guest-net', GUEST_PER_NETWORK)),
      { bucket: 'guest-pw:all', perWindow: GUEST_ALL_PER_WINDOW, siteWide: true },
      // Notes this try as one of this visitor's own on the counts above. Listed last, so a refusal names
      // a real cap. It can't fill before the visitor's own cap for ten minutes, which it never outgrows.
      { bucket: added.name, perWindow: GUEST_PER_VISITOR_MOST },
    ]);
  if (!attempt.allowed || !attempt.counted) return attempt;
  const d = db();
  // The visitor's own two caps, and the ten-minute block this try was counted in.
  const [ownWindow, ownDay] = attempt.counted;
  const block = ownWindow.slot;
  const off = 'UPDATE attempts SET count = count - 1 WHERE bucket = ? AND day = ? AND count > 0';
  // Takes as many as the visitor's own note holds off a shared count. The note and the shared counts
  // grow together in one step (`takeTry`), and here shrink together in one batch, so two right passwords
  // sent at once can't both take the same tries off.
  const back = 'UPDATE attempts SET count = MAX(0, count - (SELECT n.count FROM attempts n WHERE n.bucket = ? AND n.day = ?)) WHERE bucket = ? AND day = ? AND (SELECT n.count FROM attempts n WHERE n.bucket = ? AND n.day = ?) > 0';
  let given = false;
  let wrong = false;
  return {
    ...attempt,
    busy,
    wrongPassword: async () => {
      if (wrong || !busy) return;
      wrong = true;
      await d.prepare(off).bind(attempt.counted![2].bucket, attempt.counted![2].slot).run();
    },
    // For a right password. A try counted at the busy network's cap stays counted, because that cap is
    // there to hold down right sign-ins.
    giveBack: async () => {
      if (given) return;
      given = true;
      await d.batch([
        d.prepare(off).bind(ownWindow.bucket, ownWindow.slot),
        d.prepare(off).bind(ownDay.bucket, ownDay.slot),
        ...added.shared.map((b) => d.prepare(back).bind(added.tracker, block, b, block, added.tracker, block)),
        d.prepare('UPDATE attempts SET count = 0 WHERE bucket = ? AND day = ? AND count > 0').bind(added.tracker, block),
      ]);
    },
  };
}

/**
 * The note of this visitor's own tries on the counts shared with others, and those counts (across
 * everyone, and the visitor's /48 on IPv6), all as stored. A visitor is one IPv4 address or IPv6 /64, so
 * guests on one venue's Wi-Fi share a note, as they share every other count.
 */
async function addedByVisitor(request: Request): Promise<{ name: string; tracker: string; shared: string[] }> {
  const name = await clientBucket(request, 'guest-shared');
  const shared = [await resolveBucket('guest-pw:all')];
  if (onIpv6(request)) shared.push(await resolveBucket(await clientBucket(request, 'guest-net', 48)));
  return { name, tracker: await resolveBucket(name), shared };
}

/**
 * Notes a right guest password from this visitor's network, for the extra room above and the daily cap
 * on right sign-ins. A browser that was already signed in adds nothing, and the note stops growing at
 * the cap, so a loop of sign-ins writes nothing more. The demo keeps no note.
 * False when this visitor's note was already at the day's cap, so the sign-in must not start. `guestTry`
 * reads the note before the compare, and right passwords sent at the same moment all read it below the
 * cap, so this one statement, which adds to the note only while there is room, is what holds the cap exact.
 * Past a network's day, `attempt` (the try `guestTry` counted) says whether it took one of the
 * busy network's places, which hold that cap exact in the same way.
 * On IPv6 the /48's note holds its day's cap exact too. Right passwords from many /64s at once all read
 * the /48 below its cap in `guestTry`, so the ones that find it full here take one of the busy network's
 * places instead, as they would have a moment later, and give back their /64's note when none is left.
 */
export async function guestSignedIn(request: Request, attempt?: Try): Promise<boolean> {
  if (isDemo() || (await signedInWithPassword(request))) return true;
  const d = db();
  const day = today();
  const v6 = onIpv6(request);
  const upTo = 'INSERT INTO attempts (bucket, day, count) VALUES (?, ?, 1) ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1 WHERE count < ? RETURNING count';
  const ownKey = await resolveBucket(await clientBucket(request, 'guest-ok'));
  const notes = [d.prepare(upTo).bind(ownKey, day, v6 ? GUEST_SIGN_INS_PER_VISITOR_DAY : GUEST_SIGN_INS_PER_NETWORK_DAY)];
  if (v6) {
    notes.push(d.prepare(upTo).bind(await resolveBucket(await clientBucket(request, 'guest-oknet', 48)), day, GUEST_SIGN_INS_PER_NETWORK_DAY));
  }
  const [own, network] = await d.batch(notes);
  if (!v6) return own.results.length > 0 || !!attempt?.busy;
  if (!own.results.length) return false;
  if (network.results.length > 0 || attempt?.busy) return true;
  const late = await takeTry([{ bucket: await clientBucket(request, 'guest-busy', 48), perWindow: GUEST_SIGN_INS_PER_BUSY_NETWORK, siteWide: true }]);
  if (late.allowed) return true;
  await d.prepare('UPDATE attempts SET count = count - 1 WHERE bucket = ? AND day = ? AND count > 0').bind(ownKey, day).run();
  return false;
}

/**
 * The refusal for a visitor whose right guest passwords have reached the day's cap on fresh sign-ins.
 * An IPv4 address that reached it gets a few more places in the next ten-minute block, so given the
 * request, the refusal for one says to wait minutes, not until the day turns over.
 */
export const signInsUsedUp = (request?: Request): Try => (request && !onIpv6(request)
  ? { allowed: false, refused: { siteWide: true, soon: true }, minutesLeft: minutesLeft({ bucket: '', perWindow: 1 }), giveBack: nothing }
  : { allowed: false, refused: { siteWide: false, soon: false }, minutesLeft: minutesLeft({ bucket: '', perDay: 1 }), giveBack: nothing });

/** "about 7 minutes" or "about 5 hours", for the doors' messages. */
function waitText(minutes: number): string {
  if (minutes <= 1) return 'about a minute';
  if (minutes < 90) return `about ${minutes} minutes`;
  return `about ${Math.round(minutes / 60)} hours`;
}

/**
 * What a door says when a cap turns a try away. Guests on a venue's Wi-Fi share one count, so the
 * message says so, because otherwise a guest held up by someone else's typing has no idea why.
 */
export function tooManyTries(door: 'guest' | 'admin', attempt: Try): string {
  const refused = attempt.refused ?? { siteWide: false, soon: false };
  if (refused.crowded) {
    return door === 'guest'
      ? 'Lots of people are signing in right now. Please wait a few seconds and try again.'
      : 'Lots of sign-in tries arrived at the same moment. Please wait a few seconds and try again.';
  }
  const wait = waitText(attempt.minutesLeft ?? WINDOW_MINUTES);
  const shared = 'A shared network, such as a venue’s or hotel’s Wi-Fi, counts as one connection.';
  const when = refused.soon ? 'in the last few minutes' : 'today';
  if (door === 'guest') {
    return refused.siteWide
      ? `Too many tries from many people in the last few minutes. Please try again in ${wait}, or use the personal link we sent you.`
      : `Too many tries from this connection ${when}. ${shared} Please try again in ${wait}, or use the personal link we sent you.`;
  }
  if (refused.siteWide) {
    return `Too many wrong tries from many places in the last few minutes. Please try again in ${wait}. A browser or network that signed in here in the last two days isn’t held up by this.`;
  }
  if (refused.soon) return `Too many tries from this connection ${when}. ${shared} Please try again in ${wait}.`;
  return `Too many tries from this connection today. ${shared} Please try again in ${wait}, when the count starts fresh at midnight UTC, or change ADMIN_PASSWORD in Cloudflare to start it fresh at once.`;
}

/**
 * Replies sent with the shared password are capped per visitor, per sign-in, per IPv6 /48 and across
 * everyone, so someone with the password and many addresses can't fill the Replies page with junk.
 * The cap per sign-in makes a script sign in again every few replies, and signing in again from the
 * same browser keeps the same sign-in, while fresh sign-ins have a daily cap of their own. A /48 may
 * take only half of each ten minutes' room and a third of the day's, so one machine moving through
 * its /64s can't close replies for everyone, while phones that share a carrier's /48 still have room.
 * The day's cap across everyone keeps junk to a few hundred replies however many addresses send it,
 * and is set well above what a real crowd sends in a day. Only a reply that is saved keeps its place
 * in the count, and a reply the hosts remove gives its place back (`giveBackOpenReplies`).
 * Changing GUEST_PASSWORD starts every one of these counts fresh too.
 */
export const OPEN_REPLIES_PER_VISITOR = 15;
export const OPEN_REPLIES_PER_SIGN_IN = 5;
export const OPEN_REPLIES_PER_NETWORK = 15;
export const OPEN_REPLIES_PER_NETWORK_DAY = 100;
export const OPEN_REPLIES_ALL_PER_WINDOW = 30;
export const OPEN_REPLIES_ALL_PER_DAY = 300;

export async function openReplyTry(request: Request): Promise<Try> {
  if (isDemo()) return takeTry([]);
  const signIn = (await heldSignIn(request))?.i ?? 'none';
  return takeTry([
    { bucket: await clientBucket(request, 'open-rsvp'), perDay: OPEN_REPLIES_PER_VISITOR },
    { bucket: `open-rsvp-sign-in:${signIn}`, perDay: OPEN_REPLIES_PER_SIGN_IN },
    ...(await networkLimits(request, 'open-rsvp-net', OPEN_REPLIES_PER_NETWORK, OPEN_REPLIES_PER_NETWORK_DAY)),
    { bucket: 'open-rsvp:all', perWindow: OPEN_REPLIES_ALL_PER_WINDOW, siteWide: true },
    { bucket: 'open-rsvp:all', perDay: OPEN_REPLIES_ALL_PER_DAY, siteWide: true },
  ]);
}

/**
 * Personal-link codes that match no household. A code is 16 random bytes, so no cap is needed against
 * guessing, and a real link is looked up before any of these and never counted, so they never hold up a
 * real guest. They are there because each miss writes to the database: one IPv4 address or IPv6 /48
 * gets 60 a day, and everyone together 60 in each ten minutes. That is at most 8,640 counted misses a
 * day across everyone. D1 counts a written row for the table and for each of its indexes, so a miss that
 * starts a new count writes 3 rows and one that adds to a count writes 1, about 4 in all for a miss from a
 * fresh address. The daily cleanup (`clearOldCounts`) later deletes each new count, one more written row.
 * So strangers with thousands of addresses can use about 35,000 of the free plan's 100,000 daily writes
 * this way, or about 44,000 with the cleanup. A miss the cap refuses writes nothing.
 * The password doors take far fewer addresses to cost more. One machine moving through the /64s of five
 * IPv6 /48s keeps both password caps across everyone full all day, about 110,000 written rows, or about
 * 140,000 with the cleanup. That alone is past the free allowance, which is why guide 1 says to use
 * Workers Paid from the first guest list import until after the event.
 */
export const LINK_MISSES_PER_NETWORK_DAY = 60;
export const LINK_MISSES_ALL_PER_WINDOW = 60;

/** Counts one personal-link code that matched no household. */
export async function linkMissTry(request: Request): Promise<Try> {
  return takeTry([
    { bucket: await clientBucket(request, 'link'), perDay: LINK_MISSES_PER_NETWORK_DAY },
    { bucket: 'link:all', perWindow: LINK_MISSES_ALL_PER_WINDOW, siteWide: true },
  ]);
}

/**
 * Saves of one household's reply in a day. Each save rewrites the household's answers, so a
 * forwarded link or a script that saves in a loop could otherwise use up the whole Cloudflare
 * account's free daily database writes, and with them every sign-in door, the admin's included.
 * 40 is far more than a family changing its mind needs.
 */
export const REPLY_SAVES_PER_DAY = 40;
/** The bucket that counts a household's reply saves. newLink in admin.ts clears it, so a new link can reply again. */
export const replySaves = (householdId: string) => `reply-save:${householdId}`;

/**
 * Counts one save of a household's reply. False means the household has used up the day's saves, and
 * the reply must not be saved. The demo saves nothing, so it counts nothing.
 */
export async function takeReplySave(householdId: string): Promise<boolean> {
  if (isDemo()) return true;
  return (await takeTry([{ bucket: replySaves(householdId), perDay: REPLY_SAVES_PER_DAY }])).allowed;
}

/** Gives a counted save back, for one that wasn't saved because the form was out of date. */
export async function giveBackReplySave(householdId: string): Promise<void> {
  if (isDemo()) return;
  await db().prepare('UPDATE attempts SET count = count - 1 WHERE bucket = ? AND day = ? AND count > 0').bind(replySaves(householdId), today()).run();
}

/**
 * Password counts are kept per password. If strangers use up a cap to lock people out, changing
 * that password in Cloudflare starts a fresh count straight away, for each visitor and for everyone.
 * Shared-password replies are counted per guest password too, so a host whose old password was
 * passed around and used to send junk can change it and have the day's room for replies back at once.
 */
export async function resolveBucket(bucket: string): Promise<string> {
  if (/^admin-(pw|ok|net|mark):/.test(bucket)) return `${bucket}:${await secretMark(adminPassword())}`;
  if (/^(guest-(pw|ok|oknet|net|shared|busy)|open-rsvp(-net)?):/.test(bucket)) return `${bucket}:${await secretMark(guestPassword())}`;
  return bucket;
}

/**
 * Gives the places of shared-password replies the hosts removed back to the counts across everyone,
 * by the time each was sent: today's count for one sent today, and this ten-minute block's for one sent
 * in it. Earlier days and blocks have already started fresh. Counts per visitor and per network stay,
 * because a reply doesn't record where it came from.
 * A reply doesn't record which guest password it was sent under either, and each password has its own
 * counts. So a place goes back only while no other password's count holds a reply for that day or block.
 * After GUEST_PASSWORD changes partway through a day, removing that day's replies gives nothing back until
 * the counts start fresh, so the new password never gets more room than its caps allow.
 */
export async function giveBackOpenReplies(sentAt: string[]): Promise<void> {
  if (isDemo() || !sentAt.length) return;
  const d = db();
  const day = today();
  const block = thisWindow();
  // Times are kept as the database writes them, in UTC, like "2026-05-01 14:37:09".
  const sentToday = sentAt.filter((t) => t.slice(0, 10) === day).length;
  const sentThisBlock = sentAt.filter((t) => {
    const at = new Date(`${t.replace(' ', 'T')}Z`);
    return !Number.isNaN(at.getTime()) && windowOf(at) === block;
  }).length;
  const all = await resolveBucket('open-rsvp:all');
  // Every password's count across everyone is named "open-rsvp:all:" and that password's mark, and ";" comes right after ":".
  // The "+" before day keeps SQLite off the index on day, which on a day strangers flood the doors holds
  // tens of thousands of counts. Looked up by name instead, it reads only those few password counts, so a
  // host removing junk replies one by one doesn't use up the free plan's daily reads.
  const take = `UPDATE attempts SET count = MAX(0, count - ?) WHERE bucket = ? AND day = ?
    AND NOT EXISTS (SELECT 1 FROM attempts WHERE bucket >= 'open-rsvp:all:' AND bucket < 'open-rsvp:all;' AND bucket <> ? AND +day = ? AND count > 0)`;
  const steps = [
    ...(sentToday ? [d.prepare(take).bind(sentToday, all, day, all, day)] : []),
    ...(sentThisBlock ? [d.prepare(take).bind(sentThisBlock, all, block, all, block)] : []),
  ];
  if (steps.length) await d.batch(steps);
}

/** A short fingerprint of a password for count names, made with the key that "Sign everyone out" leaves alone. */
async function secretMark(secret: string | undefined): Promise<string> {
  if (!secret) return '';
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await bucketKey(), enc.encode(`pw:${secret}`)));
  return b64url(mac.slice(0, 9));
}

/**
 * One visitor's bucket. IPv6 addresses are grouped by their /64 network, the block one home, phone
 * or venue is usually handed, so a stranger with the same phone carrier doesn't share a guest's count.
 * Someone handed a whole /48 gets a fresh count on every /64 in it, so `networkLimits` also caps what
 * a /48 adds to each count shared by everyone. Misses of made-up personal links are grouped by /48
 * instead, and a real link is never counted at all.
 */
export async function clientBucket(request: Request, kind: string, bits: 48 | 64 = kind === 'link' ? 48 : 64): Promise<string> {
  const ip = ipNetwork(visitorAddress(request), bits);
  // Keyed, so the stored value isn't the address itself. The key sits in the same database, so
  // someone with a copy of it could still test every IPv4 address against a value.
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await bucketKey(), enc.encode(`ip:${ip}`)));
  return `${kind}:${b64url(mac.slice(0, 12))}`;
}

/**
 * Caps on what one IPv6 /48 adds to a count shared by everyone: one for ten minutes and, if given, one
 * for the day. An IPv4 address is already one visitor with a cap of its own, so it gets none.
 */
async function networkLimits(request: Request, kind: string, perWindow: number, perDay?: number): Promise<Limit[]> {
  if (!onIpv6(request)) return [];
  const bucket = await clientBucket(request, kind, 48);
  return [
    { bucket, perWindow, siteWide: true },
    ...(perDay ? [{ bucket, perDay, siteWide: true }] : []),
  ];
}

const onIpv6 = (request: Request) => ipNetwork(visitorAddress(request)).endsWith('::/48');

/**
 * The visitor's address as Cloudflare saw it. A zone with Pseudo IPv4 set to overwrite headers hands an
 * IPv6 visitor a made-up address from 240.0.0.0/4 and puts the real one in cf-connecting-ipv6, so then
 * the real one is used and IPv6 visitors keep their /64 and /48 counts. Only then, because a visitor can
 * send cf-connecting-ipv6 themselves, and believing it otherwise would let them pick a fresh count each try.
 */
export function visitorAddress(request: Request): string {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const real = request.headers.get('cf-connecting-ipv6')?.trim();
  return real?.includes(':') && /^(?:24\d|25[0-5])\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip) ? real : ip;
}

export function ipNetwork(ip: string, bits: 48 | 64 = 48): string {
  if (!ip.includes(':')) return ip;
  // An IPv4 address written the IPv6 way is still one IPv4 address.
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return `${full.slice(0, bits / 16).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/${bits}`;
}

/**
 * Whether a form was sent from another website, such as a trick page that posts to this one.
 * For forms this is the same rule Astro's own check applies, so the two never disagree, and here
 * it covers every other kind of data too. Browsers
 * that send Sec-Fetch-Site are taken at their word. Older ones send only Origin, which under this
 * site's same-origin referrer rule is the site's own address on its own forms, so anything else,
 * "null" included, is refused.
 */
export function isForeignPost(request: Request, url: URL): boolean {
  if (request.method === 'GET' || request.method === 'HEAD') return false;
  const from = request.headers.get('sec-fetch-site');
  if (from) return from !== 'same-origin' && from !== 'none';
  const origin = request.headers.get('origin');
  return !!origin && origin !== url.origin;
}

/**
 * Marks a door shown in place of another page. Its form sends the password to the door's own address,
 * and a password sent anywhere else isn't checked, so a rate-limiting rule on the doors' addresses
 * (guides/01-setup.md) covers every password try. Only src/middleware.ts adds the mark, and it can only turn
 * the check off, so a visitor who adds it to an address gains nothing.
 */
export const IN_PLACE = 'shown-in-place';

/**
 * Whether a form was sent to a door's own address exactly as written, like "/sign-in/". Astro tidies an
 * address before it picks the page, so "//sign-in/" and "/%73ign-in/" reach the door too, while a
 * rate-limiting rule that matches addresses starting with "/sign-in" may not see them as the door.
 * A password sent to such a spelling isn't checked, so the rule covers every try.
 */
export function sentToDoor(request: Request, door: string): boolean {
  const path = new URL(request.url).pathname;
  return path === door || path === door.replace(/\/$/, '');
}

/**
 * Whether an address is one of the admin pages. Only /admin itself and what is under it count, so a
 * guest page such as /admin-notes/ is shown to guests like any other page.
 */
export const isAdminPath = (path: string) => /^\/admin([/?#]|$)/.test(path);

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
