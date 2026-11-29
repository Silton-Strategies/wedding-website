/// <reference types="astro/client" />
declare namespace App {
  interface Locals {
    session: import('./lib/auth').Session | null;
    /** The page a signed-out visitor was headed to, already checked to be on this site. */
    returnTo?: string;
    visible?: ReturnType<typeof import('./lib/events').visibleEvents>;
  }
}

/** The Worker's name from wrangler.jsonc, read at build time (scripts/site-name.mjs). */
declare module 'virtual:site-name' {
  const name: string
  export default name
}
