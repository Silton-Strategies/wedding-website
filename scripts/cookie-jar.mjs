// The cookies one visitor holds, for scripts/smoke.mjs. A site can set several cookies at once, like the
// sign-in and the "reply saved" note, so each is kept by its name. Keeping only the last one would sign
// the visitor out after a reply and make a healthy site look broken.
export class CookieJar {
  #cookies = new Map();

  /** Takes in a response's Set-Cookie headers. A cookie that is emptied or already expired is dropped. */
  take(setCookies) {
    for (const line of setCookies) {
      const [pair, ...attrs] = line.split(';');
      const at = pair.indexOf('=');
      if (at < 1) continue;
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      const attr = (key) => attrs.map((a) => a.trim()).find((a) => a.toLowerCase().startsWith(`${key}=`))?.slice(key.length + 1);
      const maxAge = attr('max-age');
      const expires = attr('expires');
      const gone = !value || (maxAge !== undefined && Number(maxAge) <= 0) || (expires !== undefined && Date.parse(expires) <= Date.now());
      if (gone) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }

  /** The Cookie header to send, or an empty string when the visitor holds none. */
  get header() {
    return [...this.#cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  has(name) {
    return this.#cookies.has(name);
  }
}
