/** Source of randomness in [0, 1). Injected so tests can be deterministic. */
export type Random = () => number;

export const randomInt = (rng: Random, maxExclusive: number): number =>
  Math.floor(rng() * maxExclusive);

/** In-place Fisher–Yates shuffle */
export const shuffle = <T>(items: T[], rng: Random): T[] => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
};

/** Small deterministic PRNG (mulberry32) for tests and simulations */
export const seededRandom = (seed: number): Random => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
