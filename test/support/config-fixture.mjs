// Module hooks that hand the site's code a changed copy of this site's event.config.ts, for one test
// file. Call it before the file imports the config or the site's code:
//   useConfigShape('open-rsvp');
// The shapes are in support/config-shapes.mjs.
import { registerHooks } from 'node:module';

const config = new URL('../../event.config.ts', import.meta.url).href;
const shapes = new URL('./config-shapes.mjs', import.meta.url).href;
const own = `${config}?own`;

export function useConfigShape(shape) {
  if (!shape) throw new Error('useConfigShape needs the name of a shape in support/config-shapes.mjs.');
  const changed = `${config}?shape=${shape}`;
  registerHooks({
    resolve(specifier, context, next) {
      const out = next(specifier, context);
      // The changed copy reads the real file under its own address (?own), so only a plain import is sent to it.
      return out.url === config ? { ...out, url: changed, shortCircuit: true } : out;
    },
    load(url, context, next) {
      if (url !== changed) return next(url, context);
      const source = `import own from ${JSON.stringify(own)};\nimport { shapes } from ${JSON.stringify(shapes)};\nexport default shapes[${JSON.stringify(shape)}](own);\n`;
      return { format: 'module', source, shortCircuit: true };
    },
  });
}
