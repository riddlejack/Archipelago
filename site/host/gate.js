// A door before the site while it is not public: only who has the link gets in (`npm run preview:host`, README.md).
// The link is https://HOST/?key=KEY. It leaves a cookie, so the address one shares afterwards holds no key.
// For the public site: no `main` and no `run_worker_first` (wrangler.public.jsonc); the files are then served without any code, free of charge.
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** as long for a wrong one as for a right one */
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i); return d === 0; };
const quiet = (r) => { r.headers.set('x-robots-tag', 'noindex, nofollow'); return r; };

export default {
  async fetch(q, env) {
    // (without a key nobody gets in, rather than everybody)
    if (!env.KEY || env.KEY.length < 20) return quiet(new Response('This door has no key yet.', { status: 503 }));
    const u = new URL(q.url), pass = await hex(`photocopy ${env.KEY}`), key = u.searchParams.get('key');
    if (key !== null) {
      if (!same(await hex(`photocopy ${key}`), pass)) return quiet(new Response('This link does not open the door.', { status: 403 }));
      u.searchParams.delete('key');
      return quiet(new Response(null, { status: 303, headers: { location: u.pathname + u.search, 'set-cookie': `door=${pass}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } }));
    }
    const has = /(?:^|;\s*)door=([0-9a-f]{64})(?:;|$)/.exec(q.headers.get('cookie') ?? '')?.[1] ?? '';
    if (!same(has, pass)) return quiet(new Response('Not open yet.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }));
    const r = await env.ASSETS.fetch(q), out = new Response(r.body, r), c = out.headers.get('cache-control');
    if (c) out.headers.set('cache-control', c.replace('public', 'private'));
    return quiet(out);
  },
};
