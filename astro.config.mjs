import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { siteNamePlugin, buildChecks } from './scripts/site-name.mjs';
import { pageImages } from './scripts/page-images.mjs';
import { realFolder } from './scripts/real-folder.mjs';

// This folder by its real path. A terminal opened in it through a short or linked path, like Windows' short
// form C:\PROGRA~1, would otherwise have the local test server refuse every page (scripts/real-folder.mjs).
const here = realFolder(fileURLToPath(new URL('.', import.meta.url)));

// Astro otherwise sends anonymous usage counts to its makers from every build and local test server.
// A private family site has no reason to report anything, so it is switched off for every way the site
// is built or run. It has to be set before Astro records anything, which it does after reading this file.
process.env.ASTRO_TELEMETRY_DISABLED = '1';

/**
 * Hosts leave themselves notes in content/pages as <!-- Hosts: ... -->. Markdown would copy them into the
 * page's code, where any guest who opens View Source could read them, so every HTML comment in a page is
 * dropped while the page is built. A comment inside a code block is shown as text, and stays.
 */
const COMMENT = /<!--[\s\S]*?(-->|$)/g;
export const dropHtmlComments = {
  name: 'drop-html-comments',
  comment(node, ctx) { ctx.removeNode(node); },
  raw(node, ctx) {
    const rest = node.value.replace(COMMENT, '');
    if (rest === node.value) return;
    if (rest.trim()) ctx.setField(node, 'value', rest);
    else ctx.removeNode(node);
  },
};
const hideHostNotes = {
  name: 'hide-host-notes',
  hooks: {
    'astro:config:setup': ({ config }) => {
      const list = config.markdown.processor?.options?.hastPlugins;
      // Another Markdown processor would let the notes through, so the build stops instead.
      if (!Array.isArray(list)) throw new Error('astro.config.mjs: the host-notes step needs Astro\'s own Markdown processor (satteri). Remove the markdown.processor setting.');
      list.push(dropHtmlComments);
    },
  },
};

// Every page is built per request in the Worker, so nothing private exists as a plain file.
// Only fonts, styles and ornaments are served without a sign-in.
export default defineConfig({
  root: here,
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  // Astro refuses forms sent from other websites before src/middleware.ts runs, with a short answer of
  // its own. The middleware applies the same rule to every other kind of request, so the two never disagree.
  security: { checkOrigin: true },
  // Astro logs a failed page's whole error before src/pages/500.astro logs its own short line, and that
  // text can quote a guest's email address or a link's code. This cleans Astro's lines the same way.
  logger: { entrypoint: './src/lib/log.ts' },
  // Styles go in cached files instead of being repeated inside every page.
  build: { format: 'directory', inlineStylesheets: 'never' },
  integrations: [hideHostNotes, {
    name: 'page-images',
    hooks: { 'astro:config:setup': ({ config }) => { config.markdown.processor?.options?.hastPlugins?.push(pageImages(join(here, 'content', 'photos'))); } },
  }, buildChecks(here)],
  vite: { plugins: [siteNamePlugin(here)] },
});
