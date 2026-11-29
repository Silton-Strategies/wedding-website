import { getSetting, setSetting } from './db';

/**
 * How guests can reach the hosts: one email address or phone number, typed on the admin Settings page.
 * It is kept in the database like the private addresses, so it never sits in the site's files on GitHub,
 * where the privacy check would stop a deploy that holds a real email or phone number.
 * Pages show it only to visitors who are signed in.
 */
export const CONTACT_KEY = 'contact';
export const CONTACT_MAX = 120;

/** What a page shows: the text as typed, and a link only when the text is plainly an email or a phone number. */
export interface Reach { text: string; href: string | null }

// Only letters, digits and a few marks, so the text can't turn a mailto link into one with a subject,
// extra recipients or a script, and nothing in it needs escaping inside the link.
const EMAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const PHONE = /^\+?[0-9 ().-]+$/;

const tidy = (raw: unknown) => String(raw ?? '').replace(/\s+/g, ' ').trim();

/** A link for an email address or a phone number, or none for anything else, which then shows as plain text. */
export function reachFor(value: string | null | undefined): Reach | null {
  const text = tidy(value);
  if (!text) return null;
  if (EMAIL.test(text) && !text.includes('..')) return { text, href: `mailto:${text}` };
  const digits = text.replace(/\D/g, '');
  // Phone numbers run 7 to 15 digits worldwide. A call link keeps only the digits and a leading plus.
  if (PHONE.test(text) && digits.length >= 7 && digits.length <= 15) return { text, href: `tel:${text.startsWith('+') ? '+' : ''}${digits}` };
  return { text, href: null };
}

/** Checks what the host typed. An empty box is fine and clears the setting. */
export function checkContact(raw: unknown): { value: string; error?: string } {
  const value = tidy(raw);
  if (!value) return { value };
  if (value.length > CONTACT_MAX) return { value, error: `Keep it to ${CONTACT_MAX} characters, one email address or one phone number.` };
  if (!reachFor(value)?.href) return { value, error: 'Enter one email address, like name@example.com, or one phone number, like 555-0123.' };
  return { value };
}

/** The saved way to reach the hosts as it was typed, or an empty string. */
export async function contactValue(): Promise<string> {
  return (await getSetting(CONTACT_KEY)) ?? '';
}

/** The saved way to reach the hosts, ready for a page, or null when nothing is saved. */
export async function readContact(): Promise<Reach | null> {
  return reachFor(await getSetting(CONTACT_KEY));
}

/** Saves a value that passed checkContact. An empty one removes the setting. */
export async function saveContact(value: string): Promise<void> {
  await setSetting(CONTACT_KEY, value || null);
}
