/** Reads `?seed=<n>` as an unsigned 32-bit integer, so a run can be repeated exactly. */
export function seedFromSearch(search: string): number | null {
  const value = new URLSearchParams(search).get('seed');

  if (value === null || !/^\d{1,10}$/.test(value)) {
    return null;
  }

  const seed = Number(value);

  return seed <= 0xff_ff_ff_ff ? seed : null;
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
