import { env as cfEnv } from 'cloudflare:workers';

/**
 * What Cloudflare hands the Worker. DB is the database. The rest are set in the Cloudflare
 * dashboard under the Worker's Settings, then Variables and Secrets, or in .dev.vars on your computer.
 */
export interface SiteEnv {
  DB: D1Database;
  /** The one password guests type at the front door. Keep it short and easy to type on a phone. */
  GUEST_PASSWORD?: string;
  /** The hosts' own password for the admin pages. At least 16 characters. Never the same as the guest password. */
  ADMIN_PASSWORD?: string;
  /**
   * A livestream link (Zoom, YouTube or similar). Every signed-in guest who can see the streamed event or
   * page sees it, which on a public event is everyone with the guest password. Must start with https://.
   */
  LIVESTREAM_LINK?: string;
  /** Extra words beside the livestream link, like a meeting ID. */
  LIVESTREAM_NOTE?: string;
  /** "true" in demo mode only: fills in made-up guests, shows the demo passwords and saves nothing. */
  DEMO_MODE?: string;
}

export const env = cfEnv as unknown as SiteEnv;

/** The livestream link, only when it is a real https address. */
export function livestreamLink(): string | undefined {
  const raw = env.LIVESTREAM_LINK?.trim();
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export const isDemo = () => env.DEMO_MODE === 'true';

/**
 * The demo uses its own published passwords, never the Worker's secrets, so turning demo mode on
 * by mistake can't show a real password on the page. A real site refuses to run on a demo
 * database and the demo on a real one (db.ts), because these passwords open the admin pages.
 */
export const DEMO_PASSWORDS = { guest: 'welcome', admin: 'demo-admin-password' } as const;
/** The sample values in .dev.vars.example. They are printed in the kit's public repositories too. */
export const EXAMPLE_PASSWORDS = { guest: 'pick-a-guest-password', admin: 'pick-a-long-admin-password' } as const;
/**
 * The example guest passwords the guides show. A host or their assistant may copy one as it is, and a
 * stranger who finds a site made with the kit can try them, so they open nothing either.
 * test/published-passwords.test.mjs fails if the guides show an example that isn't listed here.
 * Only made-up examples from the kit's own docs go here. A host's real password never does, since the site refuses every password on this list.
 */
export const GUIDE_PASSWORDS = ['maple river lantern', 'blue kite orchard sunday'] as const;
const PUBLISHED = [...Object.values(DEMO_PASSWORDS), ...Object.values(EXAMPLE_PASSWORDS), ...GUIDE_PASSWORDS].map(normalizePassword);
const told = new Set<string>();

/**
 * Phones capitalize the first letter and turn hyphens into dashes and apostrophes into curly ones,
 * and a guest who heard the password said aloud types spaces where the card shows hyphens. So a
 * password is compared without case, with every kind of apostrophe as a straight one, and with
 * spaces, hyphens and every kind of dash dropped.
 */
export function normalizePassword(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[\u2018\u2019\u02bc\u2032]/g, "'").replace(/[\s\u2010-\u2015\u2212-]+/g, '');
}

/**
 * Everyone can read the demo's, the example file's and the guides' passwords, so a real site treats them as not set.
 * They are compared the way the guest door compares a typed password, so a sample pasted with a phone's
 * dashes in place of its hyphens is still caught, since the door would let in anyone typing the hyphens.
 */
const notPublished = (name: string, pw: string | undefined) => {
  if (!pw || !PUBLISHED.includes(normalizePassword(pw))) return pw;
  if (!told.has(name)) {
    told.add(name);
    console.error(`${name} is a sample password from the kit (the demo's, the one in .dev.vars.example, or an example from the guides), and anyone can read those, so the site treats it as not set. Set ${name} to a password of your own (guides/01-setup.md).`);
  }
  return undefined;
};
export const guestPassword = () => (isDemo() ? DEMO_PASSWORDS.guest : notPublished('GUEST_PASSWORD', env.GUEST_PASSWORD));
export const adminPassword = () => (isDemo() ? DEMO_PASSWORDS.admin : notPublished('ADMIN_PASSWORD', env.ADMIN_PASSWORD));
