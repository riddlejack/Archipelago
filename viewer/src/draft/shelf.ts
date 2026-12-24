// Where the library that all drafts share lies: trees, walls, bark, stone (photocopy/kits.py).

/** Where a file of the library lies. `whole` names the pictures that have no half: null where halves aren't asked for. (`#half`: load.ts draws it twice as large.) */
export const lent = (data: string, n: string, lib: string, whole: Set<string> | null): string => (whole && n.endsWith('.webp') && !whole.has(n) ? `${data}half/${n}?${lib}#half` : `${data}lib/${n}?${lib}`);
