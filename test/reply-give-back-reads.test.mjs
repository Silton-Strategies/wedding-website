// Guards what a host's "Remove" on a shared-password reply reads. On a day strangers flood the doors the
// count table holds tens of thousands of rows for that day, and the hosts may remove hundreds of junk
// replies one by one. If the check for other passwords' counts went through the index on day, each
// removal would read the whole day's counts, and a morning of cleanup could use up the free plan's
// daily reads. Fails if that check stops looking the counts up by name.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdClock } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');

// The give-back works by ten-minute block and by day, so the clock holds still (support/clock.mjs).
const held = holdClock();

test('removing a shared-password reply looks up the password counts by name, not through the whole day', async () => {
  const DB = fakeD1();
  // Throwaway passwords made up for this test.
  globalThis.testEnv = { DB, DEMO_MODE: 'false', GUEST_PASSWORD: 'paper lantern garden', ADMIN_PASSWORD: 'throwaway-admin-password-one' };
  await ensureSchema();
  const day = new Date(held).toISOString().slice(0, 10);
  // A flooded day: many other counts on the same day, as strangers' tries leave them.
  const fill = DB.sqlite.prepare('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, 1)');
  for (let i = 0; i < 500; i++) fill.run(`guest-pw:2001:db8:${i.toString(16)}::/64:mark`, day);

  const seen = [];
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => {
    const st = prepare(sql);
    const bind = st.bind;
    return { ...st, bind: (...args) => { seen.push({ sql, args }); return bind(...args); } };
  };
  await auth.giveBackOpenReplies([`${day} ${new Date(held).toISOString().slice(11, 19)}`]);
  DB.prepare = prepare;

  const takes = seen.filter((s) => /NOT EXISTS/.test(s.sql));
  assert.equal(takes.length, 2, 'one give-back for the day and one for the ten-minute block');
  for (const { sql, args } of takes) {
    const plan = DB.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => r.detail);
    assert.ok(plan.length > 0);
    assert.equal(plan.some((d) => /attempts_day/.test(d)), false, `the check must not read the day's counts through attempts_day:\n${plan.join('\n')}`);
    assert.ok(plan.some((d) => /sqlite_autoindex_attempts_1 \(bucket>\? AND bucket<\?\)/.test(d)), `the check looks up the password counts by name:\n${plan.join('\n')}`);
  }
});
