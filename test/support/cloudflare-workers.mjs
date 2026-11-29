// What the Worker would get from Cloudflare. Each test sets globalThis.testEnv first.
export const env = new Proxy({}, { get: (_, key) => globalThis.testEnv?.[key] });
