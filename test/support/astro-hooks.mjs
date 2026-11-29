// Lets a test render an .astro page or component with Astro's own container, without a build:
// the file is compiled the way the build would, its TypeScript is stripped, styles become empty
// modules, and Vite's import.meta.glob finds no files (font preloads and Markdown pages aren't needed).
// A test file loads it with `import './support/astro-hooks.mjs'`, which turns it on for that file's process.
//
// The hooks run in the test's own thread. Astro's compiler is native code, and loaded in the separate thread
// that module.register() starts, it can make a test file's process end with an error after every test in it
// passed, which shows as a failed file with no failed test, mostly on Windows.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { transform } from '@astrojs/compiler-rs';

// A folder import ("../themes") finds its index.ts, as Vite does.
export function resolve(specifier, context, next) {
  if (/^\.\.?\/[^?]*$/.test(specifier) && !/\.\w+$/.test(specifier) && context.parentURL) {
    const index = new URL(`${specifier}/index.ts`, context.parentURL);
    if (existsSync(fileURLToPath(index))) return { url: index.href, shortCircuit: true };
  }
  return next(specifier, context);
}

const noGlob = (code) => code.replace(/import\.meta\.glob(<[^>]*>)?\(/g, '((..._) => ({}))(');

export function load(url, context, next) {
  const path = url.split('?')[0];
  if (path.endsWith('.css') || /[?&]type=style\b/.test(url)) return { format: 'module', source: '', shortCircuit: true };
  if (path.endsWith('.astro')) {
    const file = fileURLToPath(path);
    const { code } = transform(readFileSync(file, 'utf8'), { filename: file, internalURL: '@astrojs/runtime/compiler-runtime', resultScopedSlot: true, resolvePath: (s) => s });
    return { format: 'module', source: noGlob(stripTypeScriptTypes(code)), shortCircuit: true };
  }
  const out = next(url, context);
  if (!path.endsWith('.ts') || !out.source) return out;
  // The source may come as text or as bytes.
  const text = typeof out.source === 'string' ? out.source : new TextDecoder().decode(out.source);
  return text.includes('import.meta.glob') ? { ...out, source: noGlob(text) } : out;
}

registerHooks({ resolve, load });
