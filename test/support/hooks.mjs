// Lets `node --test` load the site's own modules: extensionless imports find their .ts file,
// "cloudflare:workers" becomes a stand-in whose env the test sets, "astro:middleware" is Astro's own
// public copy, "?raw" imports read the file as text, "virtual:site-name" is the name the build would
// put in (scripts/site-name.mjs), and Vite's import.meta.glob finds no files, as with no pages or photos.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readSiteName } from '../../scripts/site-name.mjs';

const stub = new URL('./cloudflare-workers.mjs', import.meta.url).href;
const siteName = 'virtual:site-name';
const root = fileURLToPath(new URL('../../', import.meta.url));

export function resolve(specifier, context, next) {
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

export function load(url, context, next) {
  if (url === siteName) {
    return { format: 'module', source: `export default ${JSON.stringify(readSiteName(root))};`, shortCircuit: true };
  }
  if (url.endsWith('?raw')) {
    const text = readFileSync(fileURLToPath(url.slice(0, -4)), 'utf8');
    return { format: 'module', source: `export default ${JSON.stringify(text)};`, shortCircuit: true };
  }
  const out = next(url, context);
  if (!url.split('?')[0].endsWith('.ts') || !out.source) return out;
  const text = typeof out.source === 'string' ? out.source : new TextDecoder().decode(out.source);
  return text.includes('import.meta.glob(') || text.includes('import.meta.glob<') ? { ...out, source: text.replace(/import\.meta\.glob(<[^>]*>)?\(/g, '((..._) => ({}))(') } : out;
}
