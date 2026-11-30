// fetch + localStorage fakes. route(method, url) -> { status, body } | undefined (404).
export function installFetch(route, { token = 'tok-123' } = {}) {
  const calls = [];
  globalThis.window = { localStorage: { getItem: () => token } };
  globalThis.fetch = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    calls.push({ method, url, headers: opts.headers || {}, body: opts.body ? JSON.parse(opts.body) : undefined });
    const r = route(method, url) || { status: 404, body: { message: 'No static resource' } };
    if (r.throw) throw r.throw;
    const text = r.body === undefined ? '' : JSON.stringify(r.body);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => text, json: async () => JSON.parse(text || 'null') };
  };
  return calls;
}
let n = 0;
/** Fresh copy of a module (resets module-level caches such as the API-mode probe). */
export const fresh = (rel) => import(`${new URL(rel, import.meta.url).href}?v=${++n}`);
