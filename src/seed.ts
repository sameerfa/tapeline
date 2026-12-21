// Fresh seeds for every run.

const SEED_WORDS_A = ["blue", "early", "golden", "quiet", "bright", "open", "soft", "late", "warm", "clear", "lucky", "slow"];
const SEED_WORDS_B = ["fountain", "park", "sky", "walk", "sunrise", "bench", "tram", "river", "rooftop", "pigeon", "corner", "bridge"];

let runCounter = 0;

/**
 * A fresh, readable seed per run. Math.random() alone isn't enough: the
 * Extension Host can start from the same snapshot every launch, which made
 * runs repeat. So we mix in the clock, the OS crypto source and a counter.
 */
export function freshSeed(): string {
  runCounter++;
  const bytes = new Uint32Array(2);
  try {
    globalThis.crypto?.getRandomValues(bytes);
  } catch {
    // no crypto in this host: clock + counter still differ every run
  }
  const now = Date.now();
  const mix = (a: number, b: number): number => {
    let h = Math.imul(a ^ (a >>> 16), 0x45d9f3b) ^ b;
    h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
    return (h ^ (h >>> 16)) >>> 0;
  };
  const h1 = mix((bytes[0] ?? 0) ^ (now >>> 0), Math.floor(Math.random() * 2 ** 32) ^ runCounter);
  const h2 = mix((bytes[1] ?? 0) ^ Math.floor(now / 2 ** 32), h1 ^ Math.imul(runCounter, 2654435761));
  const a = SEED_WORDS_A[h1 % SEED_WORDS_A.length] as string;
  const b = SEED_WORDS_B[h2 % SEED_WORDS_B.length] as string;
  return `${a}-${b}-${1000 + ((h1 ^ h2) % 9000)}`;
}

