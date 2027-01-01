// Note generators, one per role. Every function returns notes timed in beats
// relative to the start of the section clip.
//
// Anti-stock rules baked in here:
// - Patterns are built from the seed (euclidean rhythms, generated hooks),
//   not picked from a short list, so two runs never share a groove.
// - Layers loop at different lengths (acid 11-16 steps, perc 5-9 steps, air
//   3/5/7 notes), so the combination keeps shifting (polymeter).
// - Chords use open voicings, anticipate the bar, and sit over pedal tones.
// - Timing and velocity get humanised per instrument in generator.ts.

import {
  BEATS_PER_BAR,
  type KeyInfo,
  type Move,
  type MoveKind,
  type Note,
  type Phase,
  type Role,
} from "./types.js";
import { SeededRandom } from "./random.js";
import { degreePitch, voiceChord, voicePitchClasses, type VoicingStyle } from "./theory.js";
import { DRUM } from "./templates.js";
import { moveAt } from "./moves.js";
import { type ModeProfile } from "./modes.js";
import { type ClubStyle } from "./club.js";
import { snapPitch } from "./midiBook.js";

export const STEP = 0.25; // one 16th note in beats

export type MotifNote = { bar: 0 | 1; step: number; degree: number; steps: number; accent: boolean; ghost: boolean };
export type AcidStep = { rest: boolean; offset: number; octave: boolean; accent: boolean; slide: boolean };
export type BassStyle = "rolling" | "offbeat" | "syncopated" | "pulse" | "walking" | "groove";
export type ChordStyle = "stabs" | "push" | "breath" | "broken" | "swell";

export type Style = {
  kickName: string;
  kick: number[];
  /** Variation played on every 4th bar. */
  kickAlt: number[];
  kickPeak: number[];
  clap: number[];
  ghosts: number[];
  hats: boolean[];
  hatAccentEvery: number;
  openHats: number[];
  percCycle: boolean[];
  percPitch: number;
  bass: BassStyle;
  /** "sub" = 41-62 Hz under everything; "mid" = a bassline you hear on a phone. */
  bassRegister: "sub" | "mid";
  bassSync: boolean[];
  chords: ChordStyle;
  stabSteps: number[];
  voicing: VoicingStyle;
  /** Delay (in beats) applied to off-16ths: UKG/Four Tet shuffle. */
  swing: number;
  motif: MotifNote[];
  /** Acid pattern, 11-16 steps long: it drifts against the bar. */
  acid: AcidStep[];
  airCycle: number;
  /** Vocal chop phrase: two bars of 16 steps, slice index (C1 + n) or -1. */
  chops: { a: number[]; b: number[]; word: number[] };
  /** Slices held long, for calm vocal pads. */
  padSlices: number[];
  chopStyle: "rhythmic" | "pad";
  /** 16th shakers inside the grooves: the hip-shaking layer. */
  shakerGroove: boolean;
  /** Per-instrument lateness in beats (humanising "feel"). */
  feel: { clap: number; hats: number; bass: number; keys: number };
  /**
   * A player's habits, per 16th step: the same push/drag and the same
   * accents every bar, like a real drummer or keys player. Consistency is
   * what makes timing feel human; pure randomness just sounds sloppy.
   */
  habits: {
    drums: { timing: number[]; velocity: number[] };
    keys: { timing: number[]; velocity: number[] };
    bass: { timing: number[]; velocity: number[] };
  };
  /** Bass mode only: grime / wave / kuthu drums and bass (see club.ts). */
  club?: ClubStyle;
  /** A bassline from your MIDI packs: two bars, semitones from its first note. */
  bassGroove?: { at: number; dur: number; rel: number }[];
};

/** The one out-of-scale chord, section-relative bars [fromBar, toBar). */
export type BorrowWindow = { fromBar: number; toBar: number; pcs: number[]; rootPc: number };

export type PartContext = {
  key: KeyInfo;
  phase: Phase;
  sectionId: string;
  startBar: number;
  lengthBars: number;
  intensity: number;
  /** Progression in effect for this section (breakdowns get the reharm). */
  progression: number[];
  mainProgression: number[];
  moves: Move[];
  style: Style;
  rng: SeededRandom;
  borrow?: BorrowWindow;
  /** Hold the chord that leads back into bar 1 at the very end. */
  loopEnding: boolean;
  /** Voicings from your MIDI packs, per scale degree. */
  voiceBook?: Map<number, number[]>;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clampVel = (v: number): number => Math.max(1, Math.min(127, Math.round(v)));
const mod = (n: number, m: number): number => ((n % m) + m) % m;

export function note(
  pitch: number,
  startTime: number,
  duration: number,
  velocity: number,
  probability?: number,
  velocityDeviation?: number,
): Note {
  return {
    pitch,
    startTime: Math.round(startTime * 1000) / 1000,
    duration: Math.max(0.05, Math.round(duration * 1000) / 1000),
    velocity: clampVel(velocity),
    ...(probability !== undefined && probability < 1 ? { probability: Math.round(probability * 100) / 100 } : {}),
    ...(velocityDeviation ? { velocityDeviation: Math.round(velocityDeviation) } : {}),
  };
}

/** Euclidean rhythm: k hits spread as evenly as possible over n steps. */
export function euclid(k: number, n: number, rotation: number): boolean[] {
  return Array.from({ length: n }, (_, i) => mod((i + rotation) * k, n) < k);
}

const stepsOf = (pattern: boolean[]): number[] =>
  pattern.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);

/** Velocity scaled by how hot the section is. */
export const energy = (ctx: PartContext, base: number): number => base * (0.72 + 0.35 * ctx.intensity);

export const has = (ctx: PartContext, kind: MoveKind, bar: number): boolean =>
  moveAt(ctx.moves, kind, ctx.startBar + bar) !== undefined;

const slowHarmony = (phase: Phase): boolean =>
  phase === "intro" || phase === "breakdown" || phase === "outro";

export const inBorrow = (ctx: PartContext, bar: number): boolean =>
  ctx.borrow !== undefined && bar >= ctx.borrow.fromBar && bar < ctx.borrow.toBar;

/** Scale degree of the chord under bar `bar` of the section. */
export function chordAt(ctx: PartContext, bar: number): number {
  const barsPerChord = slowHarmony(ctx.phase) ? 4 : 2;
  // The last 4 bars of the outro hold the progression's last chord, which
  // leads straight back into bar 1 when the track is replayed.
  if (ctx.loopEnding && ctx.phase === "outro" && bar >= ctx.lengthBars - 4) {
    return ctx.mainProgression[ctx.mainProgression.length - 1] as number;
  }
  const prog = ctx.progression;
  return prog[Math.floor(bar / barsPerChord) % prog.length] as number;
}

function chordChangesAfter(ctx: PartContext, bar: number): boolean {
  return bar + 1 < ctx.lengthBars && !inBorrow(ctx, bar + 1) && chordAt(ctx, bar + 1) !== chordAt(ctx, bar);
}

function swingAt(ctx: PartContext, step: number): number {
  return step % 2 === 1 ? ctx.style.swing : 0;
}

export function fold(p: number, low: number, high: number): number {
  while (p >= high) p -= 12;
  while (p < low) p += 12;
  return p;
}

// ---------------------------------------------------------------------------
// Style: everything below is generated per track from the seed
// ---------------------------------------------------------------------------

const KICKS: { name: string; steps: number[]; alt: number[]; weight: number }[] = [
  { name: "four on the floor", steps: [0, 4, 8, 12], alt: [0, 4, 8, 12, 14], weight: 4 },
  { name: "2-step", steps: [0, 7, 10], alt: [0, 7, 10, 14], weight: 2 },
  { name: "broken", steps: [0, 6, 10], alt: [0, 6, 10, 14], weight: 2 },
  { name: "skippy", steps: [0, 3, 8, 11], alt: [0, 3, 8, 11, 14], weight: 1 },
  { name: "half-time", steps: [0, 6, 11], alt: [0, 6, 8, 11], weight: 1 },
  { name: "rolling", steps: [0, 4, 7, 10, 12], alt: [0, 4, 7, 12], weight: 1 },
];

const CLAPS: { steps: number[]; weight: number }[] = [
  { steps: [4, 12], weight: 4 },
  { steps: [4, 12, 15], weight: 2 },
  { steps: [12], weight: 1 },
  { steps: [4, 10, 12], weight: 1 },
  { steps: [4, 12, 14], weight: 1 },
];

// Call rhythms as [step, length in steps]. Every one has a long note: the
// held note is where the feeling lives.
const CALL_RHYTHMS: [number, number][][] = [
  [[0, 2], [2, 2], [4, 6], [10, 2], [12, 4]],
  [[2, 1], [3, 3], [6, 2], [8, 8]],
  [[0, 3], [3, 3], [6, 2], [8, 2], [10, 6]],
  [[0, 1], [1, 1], [2, 4], [6, 2], [8, 8]],
  [[3, 1], [4, 4], [8, 2], [10, 2], [12, 4]],
  [[0, 6], [6, 2], [8, 2], [11, 5]],
  [[0, 2], [3, 1], [4, 2], [7, 9]],
];

/**
 * The hook. Built on rules that make melodies stick:
 * a repeated note, one big leap then a stepwise "sigh" back down, a held
 * note on a tension degree at the end of the call, and an answer that repeats
 * the start then comes home.
 */
function makeMotif(rng: SeededRandom): MotifNote[] {
  const rhythm = rng.pick(CALL_RHYTHMS);
  const clampDeg = (d: number): number => Math.max(-1, Math.min(11, d));
  const callDegrees: number[] = [];
  let d = rng.pick([2, 4, 5, 7]);
  const leapAt = rng.nextInt(1, Math.max(1, rhythm.length - 2));
  const leap = rng.pick([4, 5, -3]);
  rhythm.forEach((_, i) => {
    if (i === 0) callDegrees.push(d);
    else if (i === 1 && rng.chance(0.5)) callDegrees.push(d); // repeated note
    else if (i === leapAt) callDegrees.push((d = clampDeg(d + leap)));
    else callDegrees.push((d = clampDeg(d + (i > leapAt ? -1 : rng.pick([-1, 1, 2])))));
  });
  // End the call hanging on a tension degree (2nd, 4th, 6th or 9th).
  const prev = callDegrees[callDegrees.length - 2] ?? d;
  callDegrees[callDegrees.length - 1] = [1, 3, 5, 8].reduce((best, c) =>
    Math.abs(c - prev) < Math.abs(best - prev) ? c : best,
  );

  const out: MotifNote[] = rhythm.map(([step, len], i) => ({
    bar: 0,
    step,
    degree: callDegrees[i] as number,
    steps: len,
    accent: i === 0 || i === leapAt,
    ghost: i === leapAt - 1 && rng.chance(0.3),
  }));

  // Answer: first half repeats the call, second half walks home.
  const half = Math.ceil(rhythm.length / 2);
  const home = rng.pick([0, 4, 7]);
  let a = callDegrees[half - 1] as number;
  rhythm.forEach(([step, len], i) => {
    let degree: number;
    if (i < half) degree = callDegrees[i] as number;
    else if (i === rhythm.length - 1) degree = home;
    else degree = a = clampDeg(a + (a > home ? -1 : 1));
    out.push({ bar: 1, step, degree, steps: len, accent: i === 0, ghost: false });
  });
  return out;
}

const ACID_OFFSETS = [0, 0, 0, 2, 4, 6, 7, 9];

function makeAcid(rng: SeededRandom): AcidStep[] {
  const length = rng.weighted([11, 13, 14, 15, 16], (l) => (l === 16 ? 1 : 2));
  return Array.from({ length }, (_, i) => ({
    rest: i !== 0 && rng.chance(0.3),
    offset: i === 0 ? 0 : rng.pick(ACID_OFFSETS),
    octave: rng.chance(0.2),
    accent: i === 0 || rng.chance(0.3),
    slide: rng.chance(0.2),
  }));
}

function mutateAcid(pattern: AcidStep[], rng: SeededRandom): AcidStep[] {
  const out = pattern.map((s) => ({ ...s }));
  for (let k = 0; k < 5; k++) {
    out[rng.nextInt(1, out.length - 1)] = {
      rest: rng.chance(0.25),
      offset: rng.pick(ACID_OFFSETS),
      octave: rng.chance(0.35),
      accent: rng.chance(0.4),
      slide: rng.chance(0.3),
    };
  }
  return out;
}

/**
 * A vocal hook from slices: a 2-3 slice "word" placed on a syncopated rhythm,
 * repeated (repetition is what makes chops catchy), with an answer bar that
 * swaps in new slices on the back half. Fred again.. / house chop logic.
 */
function makeChops(rng: SeededRandom): { a: number[]; b: number[]; word: number[] } {
  const word = Array.from({ length: rng.nextInt(2, 3) }, () => rng.nextInt(0, 7));
  const hits = stepsOf(euclid(rng.nextInt(5, 8), 16, rng.nextInt(0, 15)));
  const a = new Array<number>(16).fill(-1);
  hits.forEach((step, i) => (a[step] = word[i % word.length] as number));
  const b = a.slice();
  const answer = [rng.nextInt(8, 15), rng.nextInt(8, 15)];
  for (let s = 8; s < 16; s++) b[s] = a[s] === -1 ? -1 : (answer[s % 2] as number);
  return { a, b, word };
}

export function chooseStyle(rng: SeededRandom, peakFourFloor = true, profile?: ModeProfile): Style {
  const kick = rng.weighted(KICKS, (k) => profile?.kickWeights[k.name] ?? k.weight);
  const percLength = rng.pick([5, 6, 7, 9]);
  const stabs = stepsOf(euclid(rng.nextInt(3, 5), 16, rng.nextInt(0, 15)));
  return {
    kickName: kick.name,
    kick: kick.steps,
    kickAlt: kick.alt,
    // Peaks usually drive four on the floor plus the track's own accents.
    kickPeak: peakFourFloor ? [...new Set([0, 4, 8, 12, ...kick.steps])].sort((a, b) => a - b) : kick.steps,
    clap: rng.weighted(CLAPS, (c) => c.weight).steps,
    ghosts: rng.shuffle([3, 7, 9, 11, 13, 15]).slice(0, rng.nextInt(1, 3)),
    hats: euclid(rng.nextInt(5, 12), 16, rng.nextInt(0, 15)),
    hatAccentEvery: rng.pick([2, 3, 4]),
    openHats: rng.pick([[2, 6, 10, 14], [6, 14], stepsOf(euclid(3, 16, rng.nextInt(0, 15)))]),
    percCycle: euclid(rng.nextInt(2, 3), percLength, rng.nextInt(0, percLength - 1)),
    percPitch: rng.pick([DRUM.tomLow, DRUM.tomMid, DRUM.rim]), // pads that live on the Drums rack
    bass: rng.weighted(["rolling", "offbeat", "syncopated", "pulse", "walking"] as const, (b) => profile?.bassWeights[b] ?? 1),
    bassRegister: rng.chance(0.35) ? "mid" : "sub",
    bassSync: euclid(rng.pick([5, 7]), 16, rng.nextInt(0, 15)),
    chords: rng.weighted(["stabs", "push", "breath", "broken", "swell"] as const, (c) => profile?.chordWeights[c] ?? 1),
    stabSteps: stabs.length > 0 ? stabs : [0, 6, 10],
    voicing: rng.weighted(["sevenths", "cluster", "quartal"] as const, (v) => (v === "cluster" ? 2 : 1)),
    swing: profile ? rng.range(profile.swing[0], profile.swing[1]) : rng.pick([0.02, 0.035, 0.05, 0.06]),
    motif: makeMotif(rng.fork("motif")),
    acid: makeAcid(rng.fork("acid")),
    airCycle: rng.pick([3, 5, 7]),
    chops: makeChops(rng.fork("chops")),
    padSlices: [rng.nextInt(0, 7), rng.nextInt(0, 15), rng.nextInt(0, 7)],
    chopStyle: profile?.chopStyle ?? rng.pick(["rhythmic", "pad"] as const),
    shakerGroove: rng.chance(profile?.shakerGroove ?? 0.5),
    feel: {
      clap: rng.range(0.01, 0.04),
      hats: rng.range(0, 0.025),
      bass: rng.range(0, 0.015),
      keys: rng.range(-0.01, 0.02),
    },
    habits: {
      drums: makeHabit(rng.fork("drummer"), 0.014, 8),
      keys: makeHabit(rng.fork("keys player"), 0.01, 6),
      bass: makeHabit(rng.fork("bass player"), 0.008, 6),
    },
  };
}

/** One player's timing (beats) and velocity (+/-) habit for each 16th of the bar. */
function makeHabit(rng: SeededRandom, maxLate: number, maxVel: number): { timing: number[]; velocity: number[] } {
  return {
    timing: Array.from({ length: 16 }, (_, s) =>
      s % 4 === 0 ? rng.range(-0.002, 0.003) // downbeats sit on the grid
      : s % 2 === 0 ? rng.range(-maxLate / 3, maxLate / 2)
      : rng.range(0, maxLate)), // the e's and a's drag a little
    velocity: Array.from({ length: 16 }, (_, s) => (s % 4 === 0 ? rng.range(0, maxVel) : rng.range(-maxVel, maxVel / 2))),
  };
}

// ---------------------------------------------------------------------------
// Drums
// ---------------------------------------------------------------------------

function kickPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    let steps: number[];
    if (has(ctx, "halftime", bar)) steps = [0, 10];
    else if (ctx.phase === "peak") steps = ctx.style.kickPeak;
    else if (ctx.phase === "build" || ctx.phase === "outro") steps = [0, 4, 8, 12]; // a soft heartbeat under the walk
    else steps = bar % 4 === 3 ? ctx.style.kickAlt : ctx.style.kick;
    for (const s of steps) notes.push(note(DRUM.kick, o + s * STEP, 0.25, energy(ctx, s === 0 ? 122 : 110)));
  }
  return notes;
}

function groovePart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const st = ctx.style;
  const perc = (bar: number, o: number, vel: number): void => {
    for (let s = 0; s < 16; s++) {
      const g = bar * 16 + s;
      if (st.percCycle[g % st.percCycle.length]) {
        notes.push(note(st.percPitch, o + s * STEP + swingAt(ctx, s), 0.15, energy(ctx, vel), 0.75, 16));
      }
    }
  };
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    if (has(ctx, "ratchet-fill", bar)) {
      // Aphex-style ratchet: 32nd notes on the back half, crescendo.
      notes.push(note(DRUM.clap, o + 1, 0.25, energy(ctx, 100)));
      for (let i = 0; i < 16; i++) {
        notes.push(note(i % 4 === 3 ? DRUM.tomMid : DRUM.snare, o + 2 + i * 0.125, 0.1, 40 + i * 5, i < 4 ? 0.7 : 1));
      }
      continue;
    }
    if (has(ctx, "halftime", bar)) {
      notes.push(note(DRUM.clap, o + 2, 0.25, energy(ctx, 112)));
      notes.push(note(DRUM.snare, o + 2, 0.25, energy(ctx, 90)));
      continue;
    }
    if (ctx.phase === "build" || ctx.phase === "outro") {
      // No backbeat yet: soft rims where the claps will be, plus the perc cycle.
      for (const s of st.clap) notes.push(note(DRUM.rim, o + s * STEP, 0.2, energy(ctx, 66), 0.9, 12));
      perc(bar, o, 52);
      continue;
    }
    for (const s of st.clap) notes.push(note(DRUM.clap, o + s * STEP, 0.25, energy(ctx, 108), undefined, 8));
    if (ctx.phase === "peak") {
      for (const s of st.clap) notes.push(note(DRUM.snare, o + s * STEP, 0.25, energy(ctx, 96)));
    }
    for (const s of st.ghosts) notes.push(note(DRUM.rim, o + s * STEP + swingAt(ctx, s), 0.15, energy(ctx, 56), 0.45, 15));
    perc(bar, o, 60);
  }
  return notes;
}

function hatsPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const st = ctx.style;
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    const fade = ctx.phase === "outro" ? 1 - (bar / ctx.lengthBars) * 0.6 : 1;
    if (has(ctx, "perc-3-over-4", bar)) {
      // Four Tet: accents every 3 sixteenths drift against the 4/4 grid.
      for (let s = 0; s < 16; s++) {
        const accent = (bar * 16 + s) % 3 === 0;
        notes.push(note(accent ? DRUM.hatClosed : DRUM.shaker, o + s * STEP + swingAt(ctx, s), 0.12,
          energy(ctx, accent ? 96 : 50), accent ? 1 : 0.55, 10));
      }
      continue;
    }
    const calm = ctx.phase !== "groove" && ctx.phase !== "peak";
    const halftime = has(ctx, "halftime", bar);
    st.hats.forEach((on, s) => {
      if (!on) return;
      if (halftime && s % 4 !== 0) return;
      if (calm && s % 2 === 0 && s % 4 === 0) return; // calm parts: keep the downbeats clear
      const accent = s % st.hatAccentEvery === 0;
      notes.push(note(DRUM.hatClosed, o + s * STEP + swingAt(ctx, s), 0.1,
        energy(ctx, accent ? 90 : 58) * fade * (calm ? 0.8 : 1), accent ? 1 : 0.7, 12));
    });
    if (calm) {
      for (let s = 1; s < 16; s += 2) notes.push(note(DRUM.shaker, o + s * STEP + swingAt(ctx, s), 0.1, energy(ctx, 42) * fade, 0.45, 12));
    }
    if (!calm && st.shakerGroove) {
      for (let s = 0; s < 16; s++) {
        if (s % 4 === 0) continue;
        notes.push(note(DRUM.shaker, o + s * STEP + swingAt(ctx, s), 0.08, energy(ctx, s % 2 ? 46 : 58), 0.85, 10));
      }
    }
    if (ctx.phase === "peak" || has(ctx, "hats-open", bar)) {
      for (const s of st.openHats) notes.push(note(DRUM.hatOpen, o + s * STEP, 0.4, energy(ctx, 84), undefined, 8));
    }
    if (ctx.phase === "peak") {
      for (let beat = 0; beat < 4; beat++) notes.push(note(DRUM.ride, o + beat, 0.3, energy(ctx, 70), 0.6, 10));
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Low end
// ---------------------------------------------------------------------------

function bassPitch(ctx: PartContext, degree: number): number {
  // Sub: between E0 and D#1 (41-62 Hz). Mid: an octave up, a real bassline.
  return ctx.style.bassRegister === "mid"
    ? fold(degreePitch(ctx.key, degree, 2), 36, 48)
    : fold(degreePitch(ctx.key, degree, 1), 28, 40);
}

function bassPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const rng = ctx.rng.fork("bass");
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    const degree = chordAt(ctx, bar);
    const root = inBorrow(ctx, bar) && ctx.borrow
      ? fold(ctx.borrow.rootPc, ctx.style.bassRegister === "mid" ? 36 : 28, ctx.style.bassRegister === "mid" ? 48 : 40)
      : bassPitch(ctx, degree);
    if (has(ctx, "bass-octave-bounce", bar)) {
      for (let e = 0; e < 8; e++) notes.push(note(e % 2 === 0 ? root : root + 12, o + e * 0.5, 0.4, energy(ctx, e % 2 === 0 ? 110 : 92)));
      continue;
    }
    // "Ground Arrives" opens with long sub notes: the floor appearing.
    const style = ctx.sectionId === "ground" && bar < 8 ? "sub" : ctx.style.bass;
    switch (style) {
      case "sub":
        notes.push(note(root, o, BEATS_PER_BAR - 0.1, energy(ctx, 112)));
        break;
      case "rolling":
        notes.push(note(root, o, 0.6, energy(ctx, 116)));
        notes.push(note(root, o + 3 * STEP, 0.4, energy(ctx, 92), 0.85));
        notes.push(note(root, o + 6 * STEP, 0.5, energy(ctx, 100), 0.6));
        notes.push(note(root + 12, o + 10 * STEP, 0.4, energy(ctx, 96)));
        notes.push(note(root, o + 14 * STEP, 0.3, energy(ctx, 88), 0.5));
        break;
      case "offbeat":
        for (const s of [2, 6, 10, 14]) notes.push(note(root, o + s * STEP, 0.45, energy(ctx, s === 2 ? 112 : 100)));
        notes.push(note(root, o, 0.3, energy(ctx, 90), 0.35));
        break;
      case "syncopated":
        ctx.style.bassSync.forEach((on, s) => {
          if (on) notes.push(note(s % 5 === 3 ? root + 12 : root, o + s * STEP, 0.35, energy(ctx, s === 0 ? 116 : 96), s === 0 ? 1 : 0.9));
        });
        break;
      case "pulse":
        // Moroder/Kalkbrenner 16th pulse, accents on the 8ths.
        for (let s = 0; s < 16; s++) {
          notes.push(note(s === 14 ? root + 12 : root, o + s * STEP, 0.18, energy(ctx, s % 2 === 0 ? 104 : 74), s % 2 === 0 ? 1 : 0.85));
        }
        break;
      case "groove": {
        // Your bassline's shape, moved onto this chord and into the scale.
        const half = (bar % 2) * 4;
        const [lo, hi] = ctx.style.bassRegister === "mid" ? [36, 55] : [28, 47];
        for (const g of ctx.style.bassGroove ?? []) {
          if (g.at < half || g.at >= half + 4) continue;
          const pitch = fold(snapPitch(ctx.key, root + g.rel), lo, hi);
          notes.push(note(pitch, o + g.at - half, Math.max(0.1, Math.min(g.dur, half + 4 - g.at)) * 0.95, energy(ctx, g.at === half ? 114 : 98)));
        }
        break;
      }
      case "walking": {
        const next = bar + 1 < ctx.lengthBars ? chordAt(ctx, bar + 1) : degree;
        const dir = next >= degree ? 1 : -1;
        for (let e = 0; e < 8; e++) {
          const d = e < 4 ? degree : degree + dir * Math.min(e - 3, Math.abs(next - degree));
          notes.push(note(bassPitch(ctx, d), o + e * 0.5, 0.42, energy(ctx, e % 2 === 0 ? 108 : 86), e % 2 === 0 ? 1 : 0.8));
        }
        break;
      }
    }
    // Passing note into the next chord, half the time.
    if (style !== "walking" && chordChangesAfter(ctx, bar) && rng.chance(0.5)) {
      notes.push(note(bassPitch(ctx, chordAt(ctx, bar + 1) - 1), o + 15 * STEP, 0.25, energy(ctx, 90), 0.7));
    }
  }
  return notes;
}

function acidPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const mutateRng = ctx.rng.fork("acid-mutate");
  let mutated: AcidStep[] | null = null;
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    const degree = chordAt(ctx, bar);
    const mutating = has(ctx, "acid-mutate", bar);
    if (mutating && !mutated) mutated = mutateAcid(ctx.style.acid, mutateRng);
    if (!mutating) mutated = null;
    const pattern = mutated ?? ctx.style.acid;
    // Call and response: the acid talks on bars 1-2, listens on 3-4.
    const listening = ctx.phase === "groove" && bar % 4 >= 2;
    for (let s = 0; s < 16; s++) {
      // The pattern is shorter than a bar, so it lands differently every bar.
      const st = pattern[(bar * 16 + s) % pattern.length] as AcidStep;
      if (st.rest || (listening && !st.accent)) continue;
      const pitch = degreePitch(ctx.key, degree + st.offset, 2) + (st.octave ? 12 : 0);
      notes.push(note(pitch, o + s * STEP + swingAt(ctx, s), st.slide ? STEP * 1.6 : STEP * 0.7, st.accent ? 118 : 78, s === 0 ? 1 : 0.85));
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Harmony and colour
// ---------------------------------------------------------------------------

function chordsPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const st = ctx.style;
  let prev: number[] | null = null;
  let voicing: number[] = [];
  let voicedKey = "";
  const voiceFor = (bar: number): number[] => {
    if (inBorrow(ctx, bar) && ctx.borrow) return voicePitchClasses(ctx.borrow.pcs, 52, 79, prev, true);
    const book = ctx.voiceBook?.get(chordAt(ctx, bar));
    if (book) return voicePitchClasses(book, 52, 79, prev, true);
    return voiceChord(ctx.key, chordAt(ctx, bar), st.voicing, 52, 79, prev);
  };
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    const k = inBorrow(ctx, bar) ? "borrow" : String(chordAt(ctx, bar));
    if (k !== voicedKey) {
      voicing = voiceFor(bar);
      prev = voicing;
      voicedKey = k;
    }
    const hit = (v: number[], start: number, dur: number, vel: number, prob?: number): void => {
      v.forEach((p, i) => notes.push(note(p, o + start, dur, vel - i * 3, prob, 6)));
    };

    if (inBorrow(ctx, bar)) {
      if (bar === ctx.borrow?.fromBar) {
        const len = (ctx.borrow.toBar - bar) * BEATS_PER_BAR - 0.1;
        hit(voicing, 0, len, energy(ctx, 78));
      }
      continue;
    }
    if (has(ctx, "chord-stabs", bar)) {
      // Fred again..-style piano chop: 16th stabs with a pumping velocity shape.
      for (let s = 0; s < 16; s++) {
        const accent = s % 4 === 0 || s % 4 === 3;
        hit(voicing, s * STEP, 0.18, energy(ctx, accent ? 100 : 66), accent ? 1 : 0.6);
      }
      continue;
    }
    if (slowHarmony(ctx.phase)) {
      // Strike on each change (and re-strike every 4 bars), hold until then.
      if (bar === 0 || k !== (inBorrow(ctx, bar - 1) ? "borrow" : String(chordAt(ctx, bar - 1))) || bar % 4 === 0) {
        let run = 1;
        while (bar + run < ctx.lengthBars && run < 4 && !inBorrow(ctx, bar + run) && chordAt(ctx, bar + run) === chordAt(ctx, bar)) run++;
        hit(voicing, 0, run * BEATS_PER_BAR - 0.1, energy(ctx, 68));
      }
      continue;
    }
    // Push: when the chord changes, hit the next one an 8th early (anticipation).
    const push = chordChangesAfter(ctx, bar) && st.chords !== "swell";
    const pushVoicing = push ? voiceChord(ctx.key, chordAt(ctx, bar + 1), st.voicing, 52, 79, voicing) : [];
    const cut = push ? 14 : 16;
    if (ctx.phase === "build") {
      hit(voicing, 0, 1.9, energy(ctx, 72));
      hit(voicing, 2, push ? 1.4 : 1.9, energy(ctx, 62), 0.8);
    } else {
      switch (st.chords) {
        case "stabs":
          for (const s of st.stabSteps) if (s < cut) hit(voicing, s * STEP + swingAt(ctx, s), 0.4, energy(ctx, s === st.stabSteps[0] ? 96 : 82));
          break;
        case "push":
          for (const s of [2, 6, 10]) hit(voicing, s * STEP, 0.5, energy(ctx, 86));
          if (!push) hit(voicing, 14 * STEP, 0.5, energy(ctx, 80));
          break;
        case "breath":
          hit(voicing, 0, push ? 3.4 : 3.6, energy(ctx, 80));
          if (!push) hit(voicing, 10 * STEP, 0.3, energy(ctx, 66), 0.6);
          break;
        case "broken": {
          // Arpeggiated up and down in 8ths, like a harp: Four Tet territory.
          const order = [...voicing, ...voicing.slice(1, -1).reverse()];
          for (let e = 0; e < 8; e++) {
            if (e * 2 >= cut) break;
            notes.push(note(order[e % order.length] as number, o + e * 0.5, 0.45, energy(ctx, e % 4 === 0 ? 90 : 72), e % 2 ? 0.85 : 1, 10));
          }
          break;
        }
        case "swell":
          hit(voicing, 0, 2.9, energy(ctx, 70));
          hit(voicing, 3, 0.9, energy(ctx, 60), 0.7);
          break;
      }
    }
    if (push) hit(pushVoicing, 14 * STEP, 0.5 + STEP, energy(ctx, 90));
  }
  return notes;
}

function texturePart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  // Calm sections hang the harmony over a tonic pedal: tension without effort.
  const pedal = ctx.phase === "intro" || ctx.phase === "build" || ctx.phase === "breakdown";
  const blocks: { bar: number; len: number }[] = [];
  for (let bar = 0; bar < ctx.lengthBars; bar += 4) {
    const end = Math.min(bar + 4, ctx.lengthBars);
    if (ctx.borrow && bar < ctx.borrow.fromBar && end > ctx.borrow.fromBar) {
      blocks.push({ bar, len: ctx.borrow.fromBar - bar });
      blocks.push({ bar: ctx.borrow.fromBar, len: end - ctx.borrow.fromBar });
    } else blocks.push({ bar, len: end - bar });
  }
  for (const { bar, len: lenBars } of blocks) {
    const o = bar * BEATS_PER_BAR;
    const len = lenBars * BEATS_PER_BAR - 0.05;
    const vel = energy(ctx, 64);
    if (inBorrow(ctx, bar) && ctx.borrow) {
      const [r, third, fifth] = ctx.borrow.pcs as [number, number, number];
      notes.push(note(fold(r, 36, 48), o, len, vel));
      notes.push(note(fold(third, 48, 72), o, len, vel - 6));
      notes.push(note(fold(fifth, 48, 72), o, len, vel - 8));
      notes.push(note(fold(third, 72, 96), o, len, vel - 12));
      continue;
    }
    const degree = chordAt(ctx, bar);
    const swapped = has(ctx, "texture-swap", bar);
    notes.push(note(fold(degreePitch(ctx.key, pedal ? 0 : degree, 2), 36, 48), o, len, vel));
    notes.push(note(fold(degreePitch(ctx.key, degree + 2, 4), 48, 72), o, len, vel - 6));
    notes.push(note(fold(degreePitch(ctx.key, degree + 4, 4), 48, 72), o, len, vel - 8));
    notes.push(note(degreePitch(ctx.key, degree + (swapped ? 3 : 1), 5) + (swapped ? 12 : 0), o + (swapped ? 2 : 0), len - (swapped ? 2 : 0), vel - 12));
  }
  return notes;
}

function motifNotes(ctx: PartContext, bar: number, octaveShift: number, whisper: boolean, answerVariant: boolean): Note[] {
  const out: Note[] = [];
  const o = bar * BEATS_PER_BAR;
  const half = (bar % 2) as 0 | 1;
  const rng = ctx.rng.fork(`answer-${bar}`);
  const motif = ctx.style.motif.filter((m) => m.bar === half);
  motif.forEach((m, i) => {
    if (whisper && i > 2) return;
    let degree = m.degree;
    if (answerVariant && half === 1 && i >= Math.floor(motif.length / 2) && i < motif.length - 1) {
      degree = Math.max(0, degree + rng.pick([-2, -1, 1, 2, 3]));
    }
    const pitch = degreePitch(ctx.key, degree, 4) + octaveShift;
    const vel = whisper ? 46 : energy(ctx, m.accent ? 100 : 82);
    out.push(note(pitch, o + m.step * STEP, m.steps * STEP * 0.95, vel, m.ghost ? 0.6 : whisper ? 0.85 : 1, 8));
  });
  return out;
}

/**
 * The outro plays the hook at half speed: the same tune, slowed down,
 * like someone humming it on the way home. A composer's move, not a random one.
 */
function augmentedMotif(ctx: PartContext, bar: number, rel: number): Note[] {
  const half = (Math.floor(rel / 2) % 2) as 0 | 1;
  const sub = rel % 2;
  const o = bar * BEATS_PER_BAR;
  return ctx.style.motif
    .filter((m) => m.bar === half && m.step >= sub * 8 && m.step < sub * 8 + 8)
    .map((m) => note(degreePitch(ctx.key, m.degree, 4), o + (m.step - sub * 8) * 2 * STEP, m.steps * 2 * STEP * 0.95, energy(ctx, m.accent ? 92 : 76), undefined, 6));
}

function motifPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const augStart = ctx.lengthBars - 8;
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    if (inBorrow(ctx, bar)) continue; // the borrowed chord gets the room to itself
    if (ctx.phase === "outro" && augStart >= 0 && bar >= augStart) {
      notes.push(...augmentedMotif(ctx, bar, bar - augStart));
      continue;
    }
    const absBar = ctx.startBar + bar;
    const octave = has(ctx, "motif-octave", bar) ? 12 : 0;
    const answer = has(ctx, "motif-answer", bar);
    const whisperMove = moveAt(ctx.moves, "motif-answer", absBar);
    const whisper = ctx.phase === "intro" || whisperMove?.influence === "5am33r";
    // Shape over 8 bars: A B A B' and in calm sections leave space to breathe.
    const inPhrase = bar % 8;
    const calm = ctx.phase === "intro" || ctx.phase === "outro" || ctx.phase === "build";
    if (calm && inPhrase >= 4 && inPhrase < 6) continue;
    if (ctx.phase === "intro" && bar % 4 >= 2) continue;
    notes.push(...motifNotes(ctx, bar, octave, whisper, answer || inPhrase === 7));
  }
  return notes;
}

function airPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const rng = ctx.rng.fork("air");
  let k = 0;
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    if (inBorrow(ctx, bar)) continue;
    const o = bar * BEATS_PER_BAR;
    if (has(ctx, "pointillism", bar)) {
      // Stockhausen: isolated points of sound, wide in pitch and dynamics.
      const count = rng.nextInt(3, 6);
      for (let c = 0; c < count; c++) {
        const pitch = degreePitch(ctx.key, rng.nextInt(0, 13), 5) + rng.pick([0, 12]);
        notes.push(note(pitch, o + rng.nextInt(0, 15) * STEP, 0.15, rng.nextInt(30, 115)));
      }
      continue;
    }
    if (ctx.phase === "peak" && bar >= ctx.lengthBars / 2) {
      // Anthem doubling: the hook an octave up (Kalkbrenner lift).
      notes.push(...motifNotes(ctx, bar, 12, false, false).map((n) => ({ ...n, velocity: clampVel(n.velocity * 0.7), probability: 0.8 })));
      continue;
    }
    const degree = chordAt(ctx, bar);
    const tones = [0, 2, 4, 6, 7, 9].map((d) => degreePitch(ctx.key, degree + d, 5));
    const stepEvery = ctx.intensity > 0.6 ? 1 : 2;
    for (let s = 0; s < 16; s += stepEvery) {
      // A 3/5/7-note figure cycling over a 16-step bar: never lines up the same.
      const idx = ((k % ctx.style.airCycle) * 2 + Math.floor(k / ctx.style.airCycle)) % tones.length;
      k++;
      notes.push(note(tones[idx] as number, o + s * STEP, 0.2, energy(ctx, 58), 0.35 + ctx.intensity * 0.3, 20));
    }
  }
  return notes;
}

/** Vocal chops: MIDI triggering slices of whatever vocal sits in the Simpler. */
function chopsPart(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const st = ctx.style;
  const slice = (n: number): number => 36 + n; // Simpler Slice mode: first slice on C1
  const pad = st.chopStyle === "pad" || ctx.phase === "breakdown" || ctx.phase === "intro";
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    if (inBorrow(ctx, bar)) continue;
    const o = bar * BEATS_PER_BAR;
    if (pad) {
      // Calm: a vocal held long and soft, like breath in the room.
      if (bar % 2 === 0) {
        const len = Math.min(2, ctx.lengthBars - bar) * BEATS_PER_BAR - 0.1;
        notes.push(note(slice(st.padSlices[(bar / 2) % st.padSlices.length] as number), o, len, energy(ctx, 72)));
      }
      continue;
    }
    if (ctx.phase === "build" && bar % 2 === 0) continue; // tease: every other bar
    const pattern = bar % 2 === 0 ? st.chops.a : st.chops.b;
    const stutter = has(ctx, "chop-stutter", bar);
    pattern.forEach((p, s) => {
      if (p < 0 || (stutter && s >= 8)) return;
      notes.push(note(slice(p), o + s * STEP + swingAt(ctx, s), 0.22, energy(ctx, s % 4 === 0 ? 104 : 88)));
    });
    if (stutter) {
      // 32nd-note repeats of the first syllable, building into the next bar.
      const syllable = slice(st.chops.word[0] as number);
      for (let i = 0; i < 16; i++) notes.push(note(syllable, o + 2 + i * 0.125, 0.1, 60 + i * 4));
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------

export const PART_GENERATORS: Partial<Record<Role, (ctx: PartContext) => Note[]>> = {
  kick: kickPart,
  drums: groovePart,
  hats: hatsPart,
  bass: bassPart,
  acid: acidPart,
  chords: chordsPart,
  texture: texturePart,
  motif: motifPart,
  air: airPart,
  chops: chopsPart,
};

/** Pads used on the FX lane (map your samples to these). */
export const FX_PAD: Partial<Record<MoveKind, number>> = {
  impact: 36,
  riser: 48,
  "reverse-swell": 50,
  "tape-stop": 52,
};
