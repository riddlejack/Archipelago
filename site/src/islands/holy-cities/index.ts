// The Holy Cities island: every piece of the Vatican's model, as plain buffers (types.ts).
import type { Parts } from './types';
import { buildBasilica } from './basilica';
import { buildColonnade } from './colonnade';
import { buildDome } from './dome';
import { buildSquare } from './square';

export type { Part, Parts, MaterialId } from './types';

/** The whole island. `only` keeps the modules named ('dome', 'basilica', 'colonnade', 'square'). */
export function buildIsland(only?: string[]): Parts {
  const all: Record<string, () => Parts> = { square: buildSquare, colonnade: buildColonnade, basilica: buildBasilica, dome: buildDome };
  return Object.entries(all).flatMap(([k, f]) => (!only || only.includes(k) ? f() : []));
}
