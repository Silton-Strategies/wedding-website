/**
 * Where Astro's own log lines go (astro.config.mjs, `logger`). When a page fails, Astro writes the
 * error's whole text to the log before it shows src/pages/500.astro, and that text can quote what was
 * being saved, such as a guest's email address, or a personal link's code. On Cloudflare, every warning
 * and error line is cleaned the same way 500.astro cleans its own line before it is written. Lines on
 * the hosts' own computer during a build are left whole, because only the hosts see them there.
 */
// Astro's own console logger, the one `logHandlers.console()` from astro/config names. Astro lists this
// path in its package's exports for custom loggers to build on. logHandlers only names a logger for the
// config and can't be wrapped, so this is the public way to pass lines on after cleaning them.
import consoleLog from 'astro/logger/console';

type Destination = ReturnType<typeof consoleLog>;
type Line = Parameters<Destination['write']>[0];

/** A personal link's code in an address, taken out, because anyone who can read the logs could use it. */
export const hideLinkCodes = (text: string) => text.replace(/\/invitation\/[^/\s?#'"`)]+/g, '/invitation/…');

/** Email addresses and long codes blanked, for text that may quote what a guest sent. */
export const blankPrivate = (text: string) => text.replace(/[^\s@]+@[^\s@]+/g, '[email]').replace(/[A-Za-z0-9_-]{16,}/g, '[code]');

/**
 * An error's text as the log may keep it. The message, everything before the first "at ..." line, is
 * blanked like 500.astro's line. The "at ..." lines name only the site's own code, where a long name is
 * a function or a file and not a guest's, so they keep their names and only lose email addresses.
 */
export function scrubLog(text: string): string {
  const lines = hideLinkCodes(String(text)).split('\n');
  let inStack = false;
  return lines.map((line) => {
    inStack ||= /^\s+at\s/.test(line);
    return inStack ? line.replace(/[^\s@()]+@[^\s@()]+/g, '[email]') : blankPrivate(line);
  }).join('\n');
}

/** Workers report this, and Node, where the site is built, reports its own name. */
const onCloudflare = () => (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent === 'Cloudflare-Workers';

export default function siteLog(config?: Parameters<typeof consoleLog>[0]): Destination {
  const out = consoleLog(config);
  return {
    write(line: Line) {
      const clean = onCloudflare() && (line.level === 'error' || line.level === 'warn');
      out.write(clean ? { ...line, message: scrubLog(line.message) } : line);
    },
  };
}
