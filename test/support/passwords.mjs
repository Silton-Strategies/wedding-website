// The passwords the tests sign in with, made fresh on each run. A password printed anywhere in the
// kit's public repositories opens nothing on a real site (src/lib/env.ts), so no test file prints one
// that a site would take. test/published-passwords.test.mjs fails if a test file prints one again.
import { randomInt } from 'node:crypto';

const word = () => Array.from({ length: 6 }, () => String.fromCharCode(97 + randomInt(26))).join('');
const words = (count, between) => Array.from({ length: count }, word).join(between);

/** The guest password. It is long enough to pass as an admin password too, for the tests that set both the same. */
export const GUEST = words(4, ' ');
/** The guest password a host changes to. */
export const NEW_GUEST = words(3, ' ');
export const ADMIN = words(4, '-');
/** The admin password a host changes to. */
export const NEW_ADMIN = words(4, '-');
