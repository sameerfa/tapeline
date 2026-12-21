// No rules, only tendencies. Every convention Tapeline knows is a coin the
// seed flips per run: most tracks follow most of them, every one of them gets
// broken by some tracks. The summary lists what this run broke.

import { SeededRandom } from "./random.js";
import { type ModeProfile } from "./modes.js";

export type Liberties = {
  /** When the bass shows up: the 5am33r habit is late, but not always. */
  bassEntry: "late" | "early" | "start";
  /** A soft kick under the build-up sections. */
  kickInBuilds: boolean;
  /** Peaks drive four on the floor (plus the track's own accents). */
  peakFourFloor: boolean;
  /** One beat of total silence right before the big drops. */
  silenceBeforeDrop: boolean;
  /** Chords from outside the scale: none, one or two. */
  borrowedChords: 0 | 1 | 2;
  /** Breakdowns move the first chord (same hook, new floor). */
  reharmBreakdowns: boolean;
  /** The last bars hold the chord that leads back into bar 1. */
  loopBackEnding: boolean;
  /** Where the climax should start, as a fraction of the track. */
  climaxAt: number;
  /** Fill missing lows/mids/highs with the sky texture. */
  fillSpectrum: boolean;
  intro: boolean;
  outro: boolean;
  /** Something changes at least every N bars. */
  moveEvery: number;
};

export function chooseLiberties(rng: SeededRandom, profile: ModeProfile): Liberties {
  const odds = profile.liberties;
  return {
    bassEntry: rng.weighted(["late", "early", "start"] as const, (b) => odds.bassEntry[b]),
    kickInBuilds: rng.chance(odds.kickInBuilds),
    peakFourFloor: rng.chance(odds.peakFourFloor),
    silenceBeforeDrop: rng.chance(odds.silenceBeforeDrop),
    borrowedChords: rng.weighted([0, 1, 2] as const, (n) => [2, 5, 2][n] as number),
    reharmBreakdowns: rng.chance(0.75),
    loopBackEnding: rng.chance(0.7),
    climaxAt: rng.chance(0.5) ? 0.618 : Math.round(rng.range(0.4, 0.85) * 1000) / 1000,
    fillSpectrum: rng.chance(0.6),
    intro: rng.chance(odds.intro),
    outro: rng.chance(odds.outro),
    moveEvery: rng.weighted([4, 8, 16], (n) => profile.moveEveryWeights[n] ?? 0),
  };
}

/** Plain-words list of the conventions this run broke (for the summary). */
export function describeLiberties(l: Liberties): string[] {
  const out: string[] = [];
  if (l.bassEntry === "start") out.push("bass from bar 1");
  if (l.bassEntry === "early") out.push("bass sneaks in during the build");
  if (!l.kickInBuilds) out.push("no kick under the builds");
  if (!l.peakFourFloor) out.push("peaks keep the track's own kick, no four on the floor");
  if (!l.silenceBeforeDrop) out.push("no silence before the drops");
  if (l.borrowedChords === 0) out.push("no borrowed chords, strictly in key");
  if (l.borrowedChords === 2) out.push("two borrowed chords");
  if (!l.reharmBreakdowns) out.push("breakdowns keep the original chords");
  if (!l.loopBackEnding) out.push("the ending doesn't loop back to bar 1");
  if (Math.abs(l.climaxAt - 0.618) > 0.05) out.push(`climax aimed at ${Math.round(l.climaxAt * 100)}% instead of the golden ratio`);
  if (!l.fillSpectrum) out.push("sections can leave lows/mids/highs empty");
  if (!l.intro) out.push("no intro, straight in");
  if (!l.outro) out.push("no outro, it just stops");
  if (l.moveEvery === 4) out.push("restless: a change every 4 bars");
  if (l.moveEvery === 16) out.push("patient: changes only every 16 bars");
  return out;
}
