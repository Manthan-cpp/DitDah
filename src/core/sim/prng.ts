/** Seeded randomness (Law 5). Every stochastic draw in the simulator flows through an Rng. */
export type Rng = () => number;

/** Mulberry32: tiny, fast, seedable PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draw via Box-Muller (mean 0, sd 1). Consumes two uniforms. */
export function gaussian(rng: Rng): number {
  const u1 = Math.max(rng(), Number.MIN_VALUE);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function bernoulli(rng: Rng, p: number): boolean {
  return p > 0 && rng() < p;
}

export function uniform(rng: Rng, min: number, max: number): number {
  return min + (max - min) * rng();
}
