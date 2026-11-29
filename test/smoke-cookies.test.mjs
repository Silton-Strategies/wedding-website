// The smoke test's visitor must hold every cookie the site sets, as a browser does. This fails if a second
// cookie, like the "reply saved" note, could push out the sign-in, which made a healthy site look broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CookieJar } from '../scripts/cookie-jar.mjs';

test('two cookies set at once are both kept, and sent back together', () => {
  const jar = new CookieJar();
  jar.take(['__Host-session=abc123; Path=/; HttpOnly; Secure; SameSite=Lax', '__Host-saved=1; Path=/; Max-Age=60; Secure']);
  assert.equal(jar.header, '__Host-session=abc123; __Host-saved=1');
});

test('a later cookie replaces only the one with its own name', () => {
  const jar = new CookieJar();
  jar.take(['session=old; Path=/']);
  jar.take(['saved=1; Path=/']);
  jar.take(['session=new; Path=/']);
  assert.equal(jar.header, 'session=new; saved=1');
});

test('a cookie the site clears is dropped, and the others stay', () => {
  const jar = new CookieJar();
  jar.take(['session=abc; Path=/', 'saved=1; Path=/', 'note=x; Path=/']);
  jar.take(['saved=; Path=/; Max-Age=0', 'note=x; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT']);
  assert.equal(jar.header, 'session=abc');
  assert.ok(!jar.has('saved'));
  jar.take(['session=; Path=/']);
  assert.equal(jar.header, '');
});
