// Whether the build command typed in Cloudflare's dashboard runs the kit's tests after the build. Cloudflare
// publishes whatever its deploy step finds once the build command ends, and its usual build command for Astro
// is `npm run build` alone. The check that Wrangler runs before it publishes (scripts/check-config.mjs,
// --from-wrangler) may never run there, so the build itself reads the command it was started by and stops
// a build whose command runs no tests, before anything reaches the deploy step.
import { readFileSync } from 'node:fs';

/** A command that builds the site. check-config.mjs counts too, since every build starts with it. */
const BUILD = /\b(?:npm(?:\.cmd)?\s+run(?:-script)?\s+build|astro(?:\.cmd)?\s+build|check-config\.mjs)(?![\w:-])/;
/** A command that runs the kit's tests. `npm run check` runs `npm test` too. */
const TESTS = /\b(?:npm|pnpm|yarn)(?:\.cmd)?\s+(?:run(?:-script)?\s+)?(?:test|tst|t|check)(?![\w:.-])/;
/** A shell, which is what runs a command typed with && in it. */
const SHELL = /(?:^|\/)(?:ba|da|z|k|a)?sh$/;

/**
 * The command a shell process runs: the text after -c, or what the script file it was given holds, as when
 * a build service writes the typed command into a file first. Undefined for anything else.
 */
export function shellCommand(argv, read = (f) => readFileSync(f, 'utf8')) {
  if (!argv?.length || !SHELL.test(argv[0])) return undefined;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(a)) return argv[i + 1];
    if (a.startsWith('-') || a.startsWith('+')) continue;
    try {
      return read(a).slice(0, 65536);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** This process and each one that started it, as Linux lists them, nearest first. */
function readProc(pid) {
  try {
    const argv = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
    if (argv.at(-1) === '') argv.pop();
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    // The program's name sits in brackets and may hold spaces, so the fields are read after the last one.
    const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
    return { argv, ppid };
  } catch {
    return undefined;
  }
}

/** The commands of the shells that started this process, nearest first. */
export function startedBy({ pid = process.pid, read = readProc, readFile } = {}) {
  const commands = [];
  let at = pid;
  for (let depth = 0; depth < 25 && at > 1; depth++) {
    const p = read(at);
    if (!p) break;
    const command = shellCommand(p.argv, readFile);
    if (typeof command === 'string') commands.push(command);
    if (!(p.ppid > 0) || p.ppid === at) break;
    at = p.ppid;
  }
  return commands;
}

/**
 * Whether the command that started this build runs the tests after it: true or false, or undefined when no
 * command that builds the site could be read, as on a system without /proc. The nearest shell whose command
 * builds the site decides, leaving out npm's own shell for the script being run (`own`), which is the kit's
 * build script, not the command typed in the dashboard. The command is returned too, so a message can name it.
 */
export function testsFollowBuild({ own = process.env.npm_lifecycle_script, ...rest } = {}) {
  const command = startedBy(rest).find((c) => c !== own && BUILD.test(c));
  if (command === undefined) return { follow: undefined };
  const m = BUILD.exec(command);
  const after = command.slice(m.index + m[0].length);
  const t = TESTS.exec(after);
  // Only && runs the tests when the build passed. After ; || & or a new line they run even when the build
  // stopped partway, as on a privacy problem, and their note would then let that build go live.
  const between = t ? after.slice(0, t.index) : '';
  return { follow: Boolean(t) && between.includes('&&') && !/[;|&\n\r]/.test(between.replaceAll('&&', '')), command };
}
