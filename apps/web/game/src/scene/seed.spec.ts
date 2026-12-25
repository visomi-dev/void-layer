import { describe, expect, it } from 'vitest';

import { seedFromSearch } from './seed';

describe('seed from the URL', () => {
  it.each([
    ['?seed=0', 0],
    ['?seed=42', 42],
    ['?lang=es&seed=4294967295', 4_294_967_295],
  ])('reads %s', (search, seed) => {
    expect(seedFromSearch(search)).toBe(seed);
  });

  it.each(['', '?seed=', '?seed=-1', '?seed=1.5', '?seed=abc', '?seed=4294967296', '?seed=1e3'])(
    'ignores %s',
    (search) => {
      expect(seedFromSearch(search)).toBeNull();
    },
  );
});
