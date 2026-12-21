// Music theory helpers: keys, modes, chords and voice-leading. Pure functions.

import { type KeyInfo } from "./types.js";
import { SeededRandom } from "./random.js";

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

type Mode = { name: string; intervals: number[]; weight: number; bright: boolean };

// Dorian (minor with a sunny IV) is home base; Lydian floats; Aeolian aches.
// Phrygian and plain major are rarer, not banned.
export const MODES: Mode[] = [
  { name: "Dorian", intervals: [0, 2, 3, 5, 7, 9, 10], weight: 4, bright: false },
  { name: "Aeolian", intervals: [0, 2, 3, 5, 7, 8, 10], weight: 3, bright: false },
  { name: "Lydian", intervals: [0, 2, 4, 6, 7, 9, 11], weight: 2, bright: true },
  { name: "Mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10], weight: 1, bright: true },
  { name: "Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10], weight: 1, bright: false },
  { name: "Major", intervals: [0, 2, 4, 5, 7, 9, 11], weight: 1, bright: true },
];

export const MODE_NAMES = MODES.map((m) => m.name);

// Roots that sit well for a sub bass between E1 and D2. D gets a nudge.
const ROOT_WEIGHTS: Record<number, number> = {
  0: 1, 1: 1, 2: 3, 3: 1, 4: 2, 5: 2, 6: 1, 7: 2, 8: 1, 9: 2, 10: 1, 11: 1,
};

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/**
 * Key priority: what you picked in the dialog, then Live's Scale Mode, then a
 * seeded surprise. Root and scale are resolved separately, so "A, Auto" keeps
 * Live's (or a random) scale on an A root.
 */
export function resolveKey(
  rng: SeededRandom,
  liveScale?: { root: number; intervals: number[]; name: string },
  chosen?: { root?: number; mode?: string },
): KeyInfo {
  const roots = [...Array(12).keys()];
  const randomRoot = rng.weighted(roots, (r) => ROOT_WEIGHTS[r] ?? 1);
  const randomMode = rng.weighted(MODES, (m) => m.weight);

  let fromLive = false;
  let root: number;
  if (chosen?.root !== undefined) root = mod(Math.round(chosen.root), 12);
  else if (liveScale) {
    root = mod(Math.round(liveScale.root), 12);
    fromLive = true;
  } else root = randomRoot;

  let intervals: number[];
  let modeName: string;
  const picked = chosen?.mode ? MODES.find((m) => m.name === chosen.mode) : undefined;
  if (picked) {
    intervals = picked.intervals;
    modeName = picked.name;
  } else if (liveScale) {
    fromLive = true;
    const live = liveScale.intervals.map((i) => mod(Math.round(i), 12));
    if (live.length === 7) {
      intervals = live;
      modeName = liveScale.name || "Live scale";
    } else {
      // Pentatonic/exotic scales: pick the closest 7-note mode so chords can
      // still be stacked in thirds.
      const fallback = MODES.find((m) => m.name === (live.includes(3) ? "Dorian" : "Lydian")) as Mode;
      intervals = fallback.intervals;
      modeName = `${fallback.name} (from Live's ${liveScale.name || "scale"})`;
    }
  } else {
    intervals = randomMode.intervals;
    modeName = randomMode.name;
  }

  return { root, intervals, modeName, label: `${NOTE_NAMES[root]} ${modeName}`, fromLive };
}

/** MIDI pitch of scale degree `degree` (0-based, may exceed 6 or go negative). */
export function degreePitch(key: KeyInfo, degree: number, octave: number): number {
  const n = key.intervals.length;
  const idx = mod(degree, n);
  const oct = Math.floor(degree / n);
  return 12 * (octave + 1) + key.root + (key.intervals[idx] as number) + 12 * oct;
}

/** Semitone size of the fifth stacked on a degree (7 = perfect, 6 = diminished). */
function fifthOf(key: KeyInfo, degree: number): number {
  return degreePitch(key, degree + 4, 4) - degreePitch(key, degree, 4);
}

export function isUsableChord(key: KeyInfo, degree: number): boolean {
  return fifthOf(key, degree) === 7;
}

/** Pitch classes of a chord built in thirds on `degree` (root, 3, 5, 7, 9...). */
export function chordPitchClasses(key: KeyInfo, degree: number, size: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < size; i++) out.push(mod(degreePitch(key, degree + 2 * i, 4), 12));
  return out;
}

/** Lowest pitch >= floor with the given pitch class. */
function atOrAbove(pc: number, floor: number): number {
  return floor + mod(pc - floor, 12);
}

export type VoicingStyle = "sevenths" | "cluster" | "quartal";

// Scale-step offsets from the chord root, stacked upward in this order.
const VOICING_OFFSETS: Record<VoicingStyle, number[]> = {
  sevenths: [0, 2, 4, 6], //   1 3 5 7, inversions allowed
  cluster: [0, 4, 8, 9], //    1 5 9 10: wide and open, Floating Points / Fred again.. piano
  quartal: [0, 3, 6, 9], //    stacked fourths: no clear major/minor, floats
};

/**
 * Voices pitch classes between `low` and `high`. With `rotate`, every
 * inversion is tried; otherwise the given stacking order (the "shape") is kept.
 * Picks the option that moves least from `previous`.
 */
export function voicePitchClasses(
  pcs: number[],
  low: number,
  high: number,
  previous: number[] | null,
  rotate: boolean,
): number[] {
  const candidates: number[][] = [];
  const inversions = rotate ? pcs.length : 1;
  for (let inv = 0; inv < inversions; inv++) {
    const order = [...pcs.slice(inv), ...pcs.slice(0, inv)];
    for (let start = low; start < low + 12; start++) {
      const voicing: number[] = [];
      let floor = start;
      for (const pc of order) {
        const p = atOrAbove(pc, floor);
        voicing.push(p);
        floor = p + 1;
      }
      if ((voicing[voicing.length - 1] as number) <= high) candidates.push(voicing);
    }
  }
  if (candidates.length === 0) return pcs.map((pc) => atOrAbove(pc, low));
  const centre = (low + high) / 2;
  const cost = (v: number[]): number => {
    if (!previous || previous.length === 0) {
      return Math.abs(v.reduce((a, b) => a + b, 0) / v.length - centre);
    }
    let c = 0;
    for (let i = 0; i < v.length; i++) {
      c += Math.abs((v[i] as number) - (previous[Math.min(i, previous.length - 1)] as number));
    }
    return c;
  };
  return candidates.reduce((best, v) => (cost(v) < cost(best) ? v : best));
}

/** Voices the chord on `degree` in the given style, with smooth voice-leading. */
export function voiceChord(
  key: KeyInfo,
  degree: number,
  style: VoicingStyle,
  low: number,
  high: number,
  previous: number[] | null,
): number[] {
  const pcs = VOICING_OFFSETS[style].map((o) => mod(degreePitch(key, degree + o, 4), 12));
  return voicePitchClasses(pcs, low, high, previous, style === "sevenths");
}

export type BorrowedChord = { pcs: number[]; rootPc: number; label: string };

// Semitones from the key root. Each is a chord from a neighbouring mode.
const BORROW_CANDIDATES: { label: string; semis: number[] }[] = [
  { label: "minor iv", semis: [5, 8, 0] },
  { label: "major IV", semis: [5, 9, 0] },
  { label: "bVI major", semis: [8, 0, 3] },
  { label: "bVII major", semis: [10, 2, 5] },
  { label: "major II", semis: [2, 6, 9] },
  { label: "bIII major", semis: [3, 7, 10] },
];

/**
 * One chord from outside the scale, with exactly one foreign note: enough to
 * raise the hair on your arms, not enough to sound wrong.
 */
export function borrowedChord(key: KeyInfo, rng: SeededRandom): BorrowedChord | null {
  const inScale = new Set(key.intervals.map((i) => mod(key.root + i, 12)));
  for (const c of rng.shuffle(BORROW_CANDIDATES)) {
    const pcs = c.semis.map((st) => mod(key.root + st, 12));
    if (pcs.filter((pc) => !inScale.has(pc)).length === 1) {
      return { pcs, rootPc: pcs[0] as number, label: `${NOTE_NAMES[pcs[0] as number]} (${c.label})` };
    }
  }
  return null;
}

// Four-chord loops as 0-based scale degrees. Filtered at runtime so no
// diminished chord ever lands on a downbeat.
const MINOR_PROGRESSIONS: number[][] = [
  [0, 5, 2, 6], // i  VI  III VII - wide open sky
  [5, 3, 0, 4], // VI iv  i   v   - the ache
  [0, 6, 5, 3], // i  VII VI  iv  - walking downhill into the sun
  [0, 3, 0, 6], // i  IV  i   VII - Dorian sunshine
  [3, 0, 5, 6], // iv i   VI  VII - lift
  [0, 2, 3, 5], // i  III iv  VI  - rising
];
const BRIGHT_PROGRESSIONS: number[][] = [
  [0, 1, 5, 4], // I  II  vi  V   - Lydian float
  [5, 4, 0, 1],
  [0, 6, 3, 0], // I  bVII IV I    - Mixolydian sunset
  [0, 4, 5, 1],
  [3, 0, 6, 5],
];

export function chooseProgression(key: KeyInfo, rng: SeededRandom): number[] {
  const bright = key.intervals[2] === 4;
  const pool = (bright ? BRIGHT_PROGRESSIONS : MINOR_PROGRESSIONS).filter((p) =>
    p.every((d) => isUsableChord(key, d)),
  );
  if (pool.length > 0) return rng.pick(pool).slice();
  // Fallback for unusual Live scales: tonic and whatever else is consonant.
  const usable = [0, 1, 2, 3, 4, 5, 6].filter((d) => isUsableChord(key, d));
  const others = usable.filter((d) => d !== 0);
  return [0, others[0] ?? 0, others[1] ?? 0, others[2] ?? 0];
}

/**
 * Breakdown re-harmonisation: same hook on top, a different floor under it.
 * The first chord is swapped for its relative, the emotional trick behind a
 * lot of goosebump breakdowns.
 */
export function reharmonise(key: KeyInfo, progression: number[]): number[] {
  const first = progression[0] as number;
  const candidates = [first + 5, first + 2, first + 3].map((d) => d % 7);
  const swap = candidates.find((d) => isUsableChord(key, d) && !progression.includes(d))
    ?? candidates.find((d) => isUsableChord(key, d))
    ?? first;
  return [swap, ...progression.slice(1)];
}

export function pitchName(pitch: number): string {
  return `${NOTE_NAMES[mod(pitch, 12)]}${Math.floor(pitch / 12) - 2}`;
}
