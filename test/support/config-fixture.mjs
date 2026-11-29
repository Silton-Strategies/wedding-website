// Module hooks that hand the site's code a changed copy of this site's event.config.ts, for one test
// file. Register it before the file imports the config or the site's code:
//   register('./support/config-fixture.mjs', import.meta.url, { data: { shape: 'open-rsvp' } });
// The shapes are in support/config-shapes.mjs.
const config = new URL('../../event.config.ts', import.meta.url).href;
const shapes = new URL('./config-shapes.mjs', import.meta.url).href;
const own = `${config}?own`;
let shape;

export function initialize(data) {
  shape = data?.shape;
}

export async function resolve(specifier, context, next) {
  const out = await next(specifier, context);
  // The changed copy reads the real file under its own address (?own), so only a plain import is sent to it.
  if (!shape || out.url !== config) return out;
  return { ...out, url: `${config}?shape=${shape}`, shortCircuit: true };
}

export async function load(url, context, next) {
  if (url !== `${config}?shape=${shape}`) return next(url, context);
  const source = `import own from ${JSON.stringify(own)};\nimport { shapes } from ${JSON.stringify(shapes)};\nexport default shapes[${JSON.stringify(shape)}](own);\n`;
  return { format: 'module', source, shortCircuit: true };
}
