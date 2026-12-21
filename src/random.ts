// Seeded, deterministic pseudo-random number generator.
//
// Same seed string -> same sequence, on every machine and run. This is the only
// source of randomness the generator uses, so a seed always recalls the exact
// same track. The extension hands in a fresh seed on every run, which is what
// makes every generation different.

/** Hashes a string into a 32-bit seed (xmur3). */
function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/** mulberry32 PRNG: fast, deterministic, good enough for musical choices. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SeededRandom {
  private next: () => number;

  constructor(seed: string) {
    const seedFn = xmur3(seed);
    this.next = mulberry32(seedFn());
  }

  /** Independent child stream, so one part's choices don't shift another's. */
  fork(label: string): SeededRandom {
    return new SeededRandom(`${this.nextInt(0, 2 ** 31)}:${label}`);
  }

  /** Float in [0, 1). */
  float(): number {
    return this.next();
  }

  /** Float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (max < min) {
      [min, max] = [max, min];
    }
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Returns true with probability `p` (0..1). */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Picks one element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error("Cannot pick from an empty array");
    }
    return items[this.nextInt(0, items.length - 1)] as T;
  }

  /** Picks one element, biased by non-negative weights. */
  weighted<T>(items: readonly T[], weightFor: (item: T) => number): T {
    const total = items.reduce((sum, item) => sum + Math.max(0, weightFor(item)), 0);
    if (total <= 0) return this.pick(items);
    let cursor = this.next() * total;
    for (const item of items) {
      cursor -= Math.max(0, weightFor(item));
      if (cursor <= 0) return item;
    }
    return items[items.length - 1] as T;
  }

  /** Returns a new array shuffled with Fisher-Yates (does not mutate input). */
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }
}
