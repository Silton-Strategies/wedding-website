import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DEPLOY_CHECK_VARIABLE } from '../../scripts/waivers.mjs';

// Cloudflare's build sets these, and hosts may set the deploy checks' own variables there too, so a build
// command like `npm run build && npm test` hands them to every test. A check or build a test starts would
// then run Cloudflare's deploy checks in a throwaway folder and stop. Tests that need one set it themselves.
// Cloudflare's own variables go too, an account token among them, so no test can reach a real account.
for (const k of Object.keys(process.env)) {
  if (DEPLOY_CHECK_VARIABLE.test(k)) delete process.env[k];
}
// Git Bash on Windows sets MSYSTEM, and the deploy check then words its ways past for Git Bash. The tests
// read the Command Prompt wording unless they set MSYSTEM themselves, whichever terminal runs them.
delete process.env.MSYSTEM;

// A host's computer may sign every commit with a key that asks for approval, or run a company hook before
// each commit, and the tests make commits of their own in throwaway folders. Leaving out the computer's own
// Git settings, as scripts/check-config.mjs does for its own Git calls, keeps those from stopping the tests.
// Every process a test starts inherits this. The settings file is an empty one of the kit's own, not the
// system's null device, whose Windows name some Git builds can't open as a settings file.
process.env.GIT_CONFIG_GLOBAL = fileURLToPath(new URL('./no-git-settings.gitconfig', import.meta.url));
process.env.GIT_CONFIG_NOSYSTEM = '1';

// Hosts deploy in the weeks after their reply-by date and after the event too, so the kit's own CI runs
// the tests with the clock moved to those days (test/host-copy.test.mjs). TEST_NOW starts the clock at
// that moment and it keeps ticking from there, so code that times something still sees time pass.
// It moves the clock of the tests and of the test database only. Those runs don't build the site, so the
// built Worker's own test skips, and a Worker started in Wrangler's runtime would keep the real clock anyway.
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

// The hooks run in each process's own thread. Every Node the kit supports has registerHooks, and the older
// module.register() prints a deprecation warning on newer Nodes, into output that tests and hosts read.
const { resolve, load } = await import('./hooks.mjs');
registerHooks({ resolve, load });
