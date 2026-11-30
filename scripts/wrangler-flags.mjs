// Reads the command line of the Wrangler that started a check, to find the options that change what a deploy
// publishes or where (scripts/check-config.mjs, --from-wrangler). Those never reach wrangler.jsonc, where the
// deploy checks read the site's name, addresses and settings, so they are looked for on the command line instead.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const WRANGLER = /(?:^|[\\/])wrangler(?:\.cmd|\.js|\.mjs|\.exe)?$|wrangler-dist[\\/]cli\.js$/i;

/** A Windows command line split into its parts, with quoted parts kept whole and their quote marks taken off. */
export const splitCommandLine = (line) => [...String(line ?? '').matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);

/**
 * Options that hand Wrangler a web address of its own. Each would move that address to this Worker from any
 * other Worker that has it, and replace a DNS record already there, without asking.
 */
export const ADDRESS_FLAGS = ['--domain', '--domains', '--route', '--routes'];
/**
 * Options that change which Worker a deploy replaces or what it is handed, past the checks on wrangler.jsonc:
 * --name publishes over another Worker and skips the first-deploy name check, --var puts a value such as a
 * password into the Worker as plain text, and --env or -e picks settings the checks never read.
 * --keep-vars keeps plain variables set in the dashboard, where a password may have been typed as text.
 */
export const SETTING_FLAGS = ['--name', '--var', '--env', '-e', '--keep-vars'];
const REFUSED = new RegExp(`^(${[...ADDRESS_FLAGS, ...SETTING_FLAGS].join('|')})(?:=|$)`);

/**
 * The refused options found on the nearest few processes above `start` that run Wrangler, or undefined when
 * not even the first of them could be read. `read` gives a process's arguments and its parent's id. Wrangler
 * starts the check through a shell, and npx and Wrangler's own launcher may sit between, so a few are read.
 */
export function refusedFlags(read, start) {
  const found = new Set();
  let pid = start;
  for (let depth = 0; depth < 8 && pid > 1; depth++) {
    const p = read(pid);
    if (!p) {
      if (depth === 0) return undefined;
      break;
    }
    if (p.argv.some((a) => WRANGLER.test(a))) {
      for (const a of p.argv) {
        const m = REFUSED.exec(a);
        if (m) found.add(m[1] === '-e' ? '--env' : m[1]);
      }
    }
    if (!(p.ppid > 0) || p.ppid === pid) break;
    pid = p.ppid;
  }
  return [...found];
}

/**
 * Every process on Windows, by id, as PowerShell lists them. Windows gives a script no other way to read
 * another program's command line. Undefined when PowerShell can't answer, as where it is turned off.
 */
function windowsProcesses() {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress'], { encoding: 'utf8', timeout: 20_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  try {
    const list = [JSON.parse(r.stdout)].flat();
    return new Map(list.map((p) => [Number(p.ProcessId), { argv: splitCommandLine(p.CommandLine), ppid: Number(p.ParentProcessId) }]));
  } catch {
    return undefined;
  }
}

/**
 * The refused options on the command line of the Wrangler that started this process. Linux lists each
 * process's command line in /proc, macOS answers ps, and Windows answers PowerShell. Undefined when none of
 * them could be read, so the caller can say the check didn't run.
 */
export function wranglerRefusedFlags(start = process.ppid) {
  if (process.platform === 'win32') {
    const all = windowsProcesses();
    return all ? refusedFlags((pid) => all.get(pid), start) : undefined;
  }
  return refusedFlags((pid) => {
    try {
      const argv = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      return { argv, ppid: Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]) };
    } catch {
      const ps = spawnSync('ps', ['-o', 'ppid=', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 });
      const m = /^\s*(\d+)\s+(.*)$/s.exec(ps.status === 0 ? ps.stdout.trim() : '');
      return m ? { argv: m[2].split(/\s+/), ppid: Number(m[1]) } : undefined;
    }
  }, start);
}
