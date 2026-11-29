// The site changes what it says once the reply-by date has passed, and the deploy runs these tests on a
// host's copy on any day, before or after that date and the event. A test that checks one of those
// wordings pins the day it means instead of trusting today's date.
import { after } from 'node:test';

/** Noon UTC on a YYYY-MM-DD day, moved by whole days. Wherever the event is, that moment falls within a day of it. */
export const noonOn = (day, days = 0) => Date.parse(`${day}T12:00:00Z`) + days * 86400_000;

/** Runs `fn` with Date.now() reading `at` (in ms), then gives the clock back. */
export async function atTime(at, fn) {
  const real = Date.now;
  Date.now = () => at;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

/**
 * Holds the clock still for every test in the file that calls this, a few minutes into a ten-minute block
 * at noon UTC on today's date (the date TEST_NOW moves to, when it's set). The caps on tries count by
 * ten-minute block and by UTC day, so a test that is running when a block or a day turns over sees its
 * counts start again partway and fails with nothing wrong. That happens most on a slow, busy machine, like
 * Cloudflare's build machines, and it would stop a host's deploy. A step that needs time to have passed
 * moves the clock on for that step alone, as atTime does. The test database's datetime('now') reads the
 * held clock too (support/d1.mjs).
 */
export function holdClock() {
  const realNow = Date.now;
  const clockKey = Symbol.for('test.clock');
  const realClock = globalThis[clockKey];
  const held = noonOn(new Date(realNow()).toISOString().slice(0, 10)) + 3 * 60_000;
  Date.now = () => held;
  globalThis[clockKey] = () => Date.now();
  after(() => {
    Date.now = realNow;
    globalThis[clockKey] = realClock;
  });
  return held;
}
