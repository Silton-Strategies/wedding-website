import type { APIRoute } from 'astro';
import { endSession, signedOutNote } from '../lib/auth';

/**
 * Signing out removes the cookie from this browser only. A copy of it made elsewhere keeps working
 * until it runs out, so "Sign everyone out" or a new password is the way to end every copy.
 * Clear-Site-Data also asks the browser to drop the photos it kept, so the next person on a shared
 * device can't open them. A browser that ignores it keeps them for up to an hour (middleware.ts).
 */
export const POST: APIRoute = ({ cookies, url }) => {
  endSession(cookies, url);
  // The door the browser lands on says "You're signed out", so a guest on a borrowed device can see it worked.
  const note = signedOutNote(url);
  cookies.set(note.name, '1', { ...note.options, maxAge: 60 });
  return new Response(null, { status: 302, headers: { Location: '/', 'Clear-Site-Data': '"cache"' } });
};
