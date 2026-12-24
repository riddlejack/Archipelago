// ASKED FOR AGAIN: files over a line that now and then fails.
export class Missing extends Error {}

/** What `read` makes of a file, asked for again if the line fails: one lost request among hundreds must not cost a visitor the whole place. */
export async function ask<T>(url: string, read: (r: Response) => Promise<T>, init: RequestInit = {}): Promise<T> {
  for (let go = 0; ; go++) {
    try {
      const r = await fetch(url, init);
      if (r.status === 404 || r.status === 403) throw new Missing(`${url}: ${r.status}`);
      if (!r.ok) throw new Error(`${r.status}`);
      return await read(r);
    } catch (e) {
      if (e instanceof Missing || init.signal?.aborted) throw e;
      if (go > 2) throw new Error(`${url}: ${(e as Error).message}`);
      await new Promise((f) => setTimeout(f, 300 * 3 ** go));
    }
  }
}
export const json = <T>(url: string): Promise<T> => ask(url, (r) => r.json() as Promise<T>);
export const bytes = (url: string): Promise<ArrayBuffer> => ask(url, (r) => r.arrayBuffer());
