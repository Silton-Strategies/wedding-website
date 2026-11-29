import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Every page is built per request in the Worker, so nothing private exists as a plain file.
// Only fonts, styles and ornaments are served without a sign-in.
export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  security: { checkOrigin: true },
  // Styles go in cached files instead of being repeated inside every page.
  build: { format: 'directory', inlineStylesheets: 'never' },
});
