// Loaded after support/register.mjs only by test/cap-clock-boundaries.test.mjs, in processes of its own.
// The clock starts a second before a ten-minute block ends and runs ten thousand times as fast, so a block
// turns over every 60 milliseconds and a day about every 9 seconds, the way a test on a very slow machine
// would see them pass. A test that holds its own clock still (support/clock.mjs) doesn't see it.
const BLOCK = 10 * 60_000;
const RealDate = Date;
const realNow = RealDate.now.bind(RealDate);
const startedAt = realNow();
const from = Math.ceil(startedAt / BLOCK) * BLOCK - 1000;
const now = () => from + (realNow() - startedAt) * 10_000;
RealDate.now = now;
globalThis[Symbol.for('test.clock')] = now;
globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
  apply: () => new RealDate(now()).toString(),
});
