// Lets a test render an .astro page or component with Astro's own container, without a build:
// the file is compiled the way the build would, its TypeScript is stripped, styles become empty
// modules, and Vite's import.meta.glob finds no files (font preloads and Markdown pages aren't needed).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { transform } from '@astrojs/compiler-rs';

// A folder import ("../themes") finds its index.ts, as Vite does.
export async function resolve(specifier, context, next) {
  if (/^\.\.?\/[^?]*$/.test(specifier) && !/\.\w+$/.test(specifier) && context.parentURL) {
    const index = new URL(`${specifier}/index.ts`, context.parentURL);
    if (existsSync(fileURLToPath(index))) return { url: index.href, shortCircuit: true };
  }
  return next(specifier, context);
}

const noGlob = (code) => code.replace(/import\.meta\.glob(<[^>]*>)?\(/g, '((..._) => ({}))(');

export async function load(url, context, next) {
  const path = url.split('?')[0];
  if (path.endsWith('.css') || /[?&]type=style\b/.test(url)) return { format: 'module', source: '', shortCircuit: true };
  if (path.endsWith('.astro')) {
    const file = fileURLToPath(path);
    const { code } = transform(readFileSync(file, 'utf8'), { filename: file, internalURL: '@astrojs/runtime/compiler-runtime', resultScopedSlot: true, resolvePath: (s) => s });
    return { format: 'module', source: noGlob(stripTypeScriptTypes(code)), shortCircuit: true };
  }
  const out = await next(url, context);
  if (path.endsWith('.ts') && out.source && String(out.source).includes('import.meta.glob')) return { ...out, source: noGlob(String(out.source)) };
  return out;
}
