/**
 * Stops the build when event.config.ts or a page's settings has a mistake, such as a misspelled
 * theme, a date that doesn't exist or a page for an event that isn't there. Without this, the
 * site would build and then show an error page to every guest. It also checks that wrangler.jsonc
 * gives this site its own database, so two sites in one Cloudflare account never share guests.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateConfig } from '../src/lib/validate.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { default: config } = await import(join(root, 'event.config.ts'));
const themes = readdirSync(join(root, 'src/themes')).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => f.replace(/\.ts$/, ''));

// Reads the few settings at the top of each Markdown page. Lists may be written [a, b] or as one word.
const pages = readdirSync(join(root, 'content/pages')).filter((f) => f.endsWith('.md')).map((f) => {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(root, 'content/pages', f), 'utf8'))?.[1] ?? '';
  const raw = /^for:\s*(.+)$/m.exec(head)?.[1]?.trim();
  const list = raw === undefined ? undefined : raw.startsWith('[') ? raw.slice(1, -1).split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean) : raw.replace(/^['"]|['"]$/g, '');
  return { slug: f.replace(/\.md$/, ''), for: list };
});

const problems = validateConfig(config, themes, pages);

const wrangler = readFileSync(join(root, 'wrangler.jsonc'), 'utf8');
const name = /"name"\s*:\s*"([^"]+)"/.exec(wrangler)?.[1];
const dbName = /"database_name"\s*:\s*"([^"]+)"/.exec(wrangler)?.[1];
const demo = /"DEMO_MODE"\s*:\s*"true"/.test(wrangler);
if (dbName && dbName !== name) problems.push(`wrangler.jsonc: "database_name" (${dbName}) should match "name" (${name}), so this site keeps its own guest list.`);
// Cloudflare's GitHub deploys set WORKERS_CI, and `npm run deploy` passes --deploy.
const deploying = process.argv.includes('--deploy') || process.env.WORKERS_CI === '1';
if (!demo && deploying && name === 'my-event-site') {
  problems.push('wrangler.jsonc: change "name" and "database_name" from my-event-site to your own site name before deploying.');
}

if (problems.length) {
  console.error(`Found ${problems.length} thing${problems.length === 1 ? '' : 's'} to fix:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('event.config.ts, the pages and wrangler.jsonc look right.');
