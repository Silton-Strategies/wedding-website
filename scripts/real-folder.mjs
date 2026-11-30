// The local test server only serves files inside the site's folder, and it checks that against each file's
// real, full path. A folder reached another way, like Windows' short form C:\PROGRA~1 or a linked
// folder, then looks like somewhere else, and Vite refuses any path with a short-form part outright. Every
// page then fails with "Failed to load url ... Does the file exist?". These give the folder's real path, the
// one the server compares against.
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The folder's real, full path. */
export function realFolder(path) {
  const real = realpathSync.native(path);
  // A folder on a network drive the computer reaches by a letter, like Z:, is spelled \\server\share once
  // resolved. Vite spells it by the letter, as the host does, so that spelling stays.
  return real.startsWith('\\\\') && !path.startsWith('\\\\') ? path : real;
}

/** A new empty folder in the system's temporary folder, by its real path. */
export function tempFolder(prefix) {
  return mkdtempSync(join(realFolder(tmpdir()), prefix));
}
