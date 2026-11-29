import { env as cfEnv } from 'cloudflare:workers';

/**
 * What Cloudflare hands the Worker. DB is the database. The rest are set in the Cloudflare
 * dashboard under the Worker's Settings, then Variables and Secrets, or in .dev.vars on your computer.
 */
export interface SiteEnv {
  DB: D1Database;
  /** The one password guests type at the front door. Keep it short and easy to type on a phone. */
  GUEST_PASSWORD?: string;
  /** The hosts' own password for the admin pages. At least 12 characters. Never the same as the guest password. */
  ADMIN_PASSWORD?: string;
  /** A livestream link (Zoom, YouTube or similar), shown only to signed-in guests. Must start with https://. */
  LIVESTREAM_LINK?: string;
  /** Extra words beside the livestream link, like a meeting ID. */
  LIVESTREAM_NOTE?: string;
  /** "true" on the public demo only: fills in made-up guests, shows the demo passwords and saves nothing. */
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
 * by mistake can't show a real password on the page. It also refuses to start on a database that
 * already holds guests (see demo/seed.ts), because these passwords open the admin pages.
 */
export const DEMO_PASSWORDS = { guest: 'welcome', admin: 'demo-admin-password' } as const;
export const guestPassword = () => (isDemo() ? DEMO_PASSWORDS.guest : env.GUEST_PASSWORD);
export const adminPassword = () => (isDemo() ? DEMO_PASSWORDS.admin : env.ADMIN_PASSWORD);
