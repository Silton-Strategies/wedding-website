import { register } from 'node:module';

// Cloudflare's build sets these, and hosts may set the deploy checks' own variables there too, so a build
// command like `npm run build && npm test` hands them to every test. A check or build a test starts would
// then run Cloudflare's deploy checks in a throwaway folder and stop. Tests that need one set it themselves.
for (const k of Object.keys(process.env)) {
  if (/^(WORKERS_CI|WRANGLER_|REPO_PRIVATE_CONFIRMED$|DEPLOY_OUTSIDE_MAIN$|KEEP_SAMPLE_WORDS$|ALLOW_UNKNOWN_BRANCH$|ALLOW_LIVE_NOT_ON_MAIN$|CLOUDFLARE_ACCOUNT_ID$)/.test(k)) delete process.env[k];
}

// Hosts deploy in the weeks after their reply-by date and after the event too, so the kit's own CI runs
// every test with the clock moved to those days (test/host-copy.test.mjs). TEST_NOW starts the clock at
// that moment and it keeps ticking from there, so code that times something still sees time pass.
// Tests that pin their own time still replace Date.now as before.
if (process.env.TEST_NOW) {
  const start = Date.parse(process.env.TEST_NOW);
  if (!Number.isFinite(start)) throw new Error(`TEST_NOW must be a date and time like 2027-01-31T12:00:00Z, not "${process.env.TEST_NOW}".`);
  const RealDate = Date;
  const realNow = RealDate.now.bind(RealDate);
  const offset = start - realNow();
  const now = () => realNow() + offset;
  RealDate.now = now;
  // The test database's own clock follows this one too (support/d1.mjs).
  globalThis[Symbol.for('test.clock')] = now;
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
    apply: () => new RealDate(now()).toString(),
  });
}

register('./hooks.mjs', import.meta.url);
