/** The memory behind an answer, to be handed over to another worker and not copied. */
export function memory(answer: unknown): ArrayBuffer[] {
  const give = new Set<ArrayBuffer>(), look = (v: unknown): void => {
    if (v instanceof ArrayBuffer) give.add(v);
    else if (ArrayBuffer.isView(v)) give.add(v.buffer as ArrayBuffer);
    else if (Array.isArray(v)) { if (typeof v[0] !== 'number') v.forEach(look); }
    else if (v && typeof v === 'object' && !(v instanceof Blob)) Object.values(v).forEach(look);
  };
  look(answer);
  return [...give];
}
