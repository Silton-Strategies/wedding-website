// A database the way a run of the demo leaves it, for tests of what the event site does with one. A host may
// have tried the demo while their copy still held the sample, then put in their own event. Demo mode runs
// only on the sample (src/demo/seed.ts), so in a host's own copy the database is marked for the demo the way
// the demo marks it, instead of by running it.
import { fakeD1 } from './d1.mjs';
import { sampleConfig } from './sample-shape.mjs';

export async function demoDatabase() {
  const { ensureSchema } = await import('../../src/lib/db.ts');
  const DB = fakeD1();
  globalThis.testEnv = { DB, DEMO_MODE: sampleConfig ? 'true' : 'false' };
  await ensureSchema();
  if (!sampleConfig) DB.sqlite.exec("UPDATE settings SET value = 'demo' WHERE key = 'purpose'");
  return DB;
}
