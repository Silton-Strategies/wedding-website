// The site changes what it says once the reply-by date has passed, and the deploy runs these tests on a
// host's copy on any day, before or after that date and the event. A test that checks one of those
// wordings pins the day it means instead of trusting today's date.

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
