// Lets `node --test` load the site's own modules: extensionless imports find their .ts file,
// "cloudflare:workers" becomes a stand-in whose env the test sets, "astro:middleware" is Astro's own
// public copy, "?raw" imports read the file as text, and "virtual:site-name" is the name the build would
// put in (scripts/site-name.mjs).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const stub = new URL('./cloudflare-workers.mjs', import.meta.url).href;
const siteName = 'virtual:site-name';
const root = fileURLToPath(new URL('../../', import.meta.url));

export async function resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') return { url: stub, shortCircuit: true };
  if (specifier === siteName) return { url: `${siteName}`, shortCircuit: true };
  if (specifier === 'astro:middleware') return next('astro/middleware', context);
  const [path, query] = specifier.split('?');
  if ((path.startsWith('./') || path.startsWith('../')) && !/\.[cm]?[jt]s$|\.csv$|\.json$/.test(path) && context.parentURL) {
    const ts = new URL(`${path}.ts`, context.parentURL);
    if (existsSync(fileURLToPath(ts))) return { url: ts.href + (query ? `?${query}` : ''), shortCircuit: true };
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url === siteName) {
    const { readSiteName } = await import('../../scripts/site-name.mjs');
    return { format: 'module', source: `export default ${JSON.stringify(readSiteName(root))};`, shortCircuit: true };
  }
  if (url.endsWith('?raw')) {
    const text = readFileSync(fileURLToPath(url.slice(0, -4)), 'utf8');
    return { format: 'module', source: `export default ${JSON.stringify(text)};`, shortCircuit: true };
  }
  return next(url, context);
}
