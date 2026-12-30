// Bass mode: UK grime, wave and kuthu for the club.
//
// Drums and bass speak each flavour's own language:
// - grime: half-time snare on beat 3, sparse syncopated kicks, square bass
//   that hits with the kick
// - wave: the same half-time skeleton, trap-style hat rolls, a sliding 808
//   that follows the kick (legato notes, so a synth with glide slides)
// - kuthu: the parai leads in 6/8 (two 6/8 bars per 4/4 bar, as triplets at
//   140), claps on the backbeat, bass locked to the parai accents
// Harmony, the hook and the vocal chops come from the main engine, so the
// tune is still 5am33r. One flavour runs the verses and hooks; another one
// takes over the switch-up and the bassline of Hook 2 (the VIP switch).

import { BEATS_PER_BAR, type KeyInfo, type Note } from "./types.js";
import { SeededRandom } from "./random.js";
import { DRUM } from "./templates.js";
import { degreePitch } from "./theory.js";
import { moveAt } from "./moves.js";
import { PART_GENERATORS, type ChordStyle, chordAt, energy, fold, has, inBorrow, note, type PartContext } from "./parts.js";

export type Flavor = "grime" | "wave" | "kuthu";

/** A hit inside one bar, in beats. */
type Hit = { at: number; accent: boolean };

export type Kit = {
  kickVerse: number[];
  kickHook: number[];
  /** Snare (grime, wave) or clap (kuthu) positions. */
  backbeat: number[];
  ghosts: number[];
  /** Extra square-bass hits on top of the kick (grime). */
  bassExtra: number[];
  roll: "32nd" | "triplet";
  /** Kuthu: the parai figure over 12 triplet slots. */
  parai: Hit[];
};

export type ClubStyle = {
  flavor: Flavor;
  switchFlavor: Flavor;
  chords: ChordStyle;
  kits: Record<Flavor, Kit>;
};

export const FLAVOR_NAME: Record<Flavor, string> = { grime: "UK grime", wave: "wave", kuthu: "kuthu" };
export const SWITCH_SECTION: Record<Flavor, { name: string; mood: string }> = {
  kuthu: { name: "Kuthu Break", mood: "the beat flips into parai triplets, everyone claps on the back" },
  grime: { name: "Grime Switch", mood: "straight 140 half-time, square bass, the room bounces" },
  wave: { name: "Wave Switch", mood: "the floor slides: rolling hats and a gliding 808" },
};
const BASS_NAME: Record<Flavor, string> = { grime: "square-wave bass", wave: "sliding 808", kuthu: "parai-locked bass" };

const T = 1 / 3; // one triplet 8th, in beats

// One 6/8 bar = 6 triplet slots. Accents fall on the pulses (slot 0 and 3).
const PARAI_FIGURES: number[][] = [
  [0, 2, 3, 5], // DANG . ka DANG . ka
  [0, 1, 3, 4, 5],
  [0, 2, 4], // three against two
  [0, 3, 4],
];

function makeKit(flavor: Flavor, rng: SeededRandom): Kit {
  if (flavor === "kuthu") {
    const figure = rng.pick(PARAI_FIGURES);
    const parai = [0, 6].flatMap((cell) => figure.map((s) => ({ at: (cell + s) * T, accent: s % 3 === 0 })));
    return {
      kickVerse: rng.chance(0.5) ? [0, 2] : [0, 2, 3 + 2 * T],
      kickHook: [0, 1, 2, 3],
      backbeat: [1, 3],
      ghosts: [],
      bassExtra: [],
      roll: "triplet",
      parai,
    };
  }
  const grime = flavor === "grime";
  return {
    kickVerse: rng.pick(grime
      ? [[0, 2.5], [0, 0.75, 2.5], [0, 2.5, 3.5], [0, 1.75, 2.5]]
      : [[0, 1.75, 2.5], [0, 2.75], [0, 0.75, 2.5]]),
    kickHook: rng.pick(grime
      ? [[0, 0.75, 2.5, 3.25], [0, 1.5, 2.5], [0, 0.75, 1.75, 2.5]]
      : [[0, 1.5, 2.5, 2.75], [0, 0.75, 1.75, 2.5], [0, 1.75, 2.5, 3.5]]),
    backbeat: [2],
    ghosts: rng.shuffle([0.75, 1.75, 3.25, 3.75]).slice(0, rng.nextInt(0, 2)),
    bassExtra: rng.pick(grime ? [[1.5], [3.25], [1.5, 3.5], []] : [[], [3.5]]),
    roll: grime || rng.chance(0.5) ? "32nd" : "triplet",
    parai: [],
  };
}

export function chooseClub(rng: SeededRandom): ClubStyle {
  const all: Flavor[] = ["grime", "wave", "kuthu"];
  const flavor = rng.weighted(all, (f) => ({ grime: 4, wave: 4, kuthu: 3 })[f]);
  const others = all.filter((f) => f !== flavor);
  // Kuthu is the favourite switch-up; a kuthu track switches to grime or wave.
  const switchFlavor: Flavor = flavor === "kuthu"
    ? rng.pick(others)
    : rng.chance(0.75) ? "kuthu" : (others.find((f) => f !== "kuthu") as Flavor);
  const chords: ChordStyle = flavor === "grime" ? "stabs" : flavor === "kuthu" ? "push" : rng.pick(["swell", "breath"] as const);
  return {
    flavor,
    switchFlavor,
    chords,
    kits: { grime: makeKit("grime", rng.fork("grime")), wave: makeKit("wave", rng.fork("wave")), kuthu: makeKit("kuthu", rng.fork("kuthu")) },
  };
}

export function clubLabel(c: ClubStyle): string {
  return `${FLAVOR_NAME[c.flavor]} verses and hooks · ${FLAVOR_NAME[c.switchFlavor]} switch-up · ${BASS_NAME[c.flavor]}, Hook 2 on ${BASS_NAME[c.switchFlavor]}`;
}

// ---------------------------------------------------------------------------

const club = (ctx: PartContext): ClubStyle => ctx.style.club as ClubStyle;
const flavorOf = (ctx: PartContext): Flavor => (ctx.sectionId === "switch-up" ? club(ctx).switchFlavor : club(ctx).flavor);
const kitOf = (ctx: PartContext): Kit => club(ctx).kits[flavorOf(ctx)];
const isHook = (ctx: PartContext): boolean => ctx.phase === "peak";

/** 0..1 progress through the build-roll covering this bar, or -1. */
function rollProgress(ctx: PartContext, bar: number, beat: number): number {
  const m = moveAt(ctx.moves, "build-roll", ctx.startBar + bar);
  if (!m) return -1;
  return (ctx.startBar + bar - m.bar + beat / BEATS_PER_BAR) / m.bars;
}

function clubKick(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const f = flavorOf(ctx);
  const kit = kitOf(ctx);
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    let hits = isHook(ctx) ? kit.kickHook : kit.kickVerse;
    if (rollProgress(ctx, bar, 0) >= 0) hits = [0]; // the roll gets the room
    // A pickup into every new 8-bar phrase.
    if (bar % 8 === 7 && ctx.phase !== "build") hits = [...hits, f === "kuthu" ? 3 + 2 * T : 3.75];
    for (const at of new Set(hits)) notes.push(note(DRUM.kick, o + at, 0.25, energy(ctx, at === 0 ? 124 : 112)));
  }
  return notes;
}

function clubDrums(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const f = flavorOf(ctx);
  const kit = kitOf(ctx);
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    if (has(ctx, "ratchet-fill", bar)) {
      notes.push(note(DRUM.clap, o + 2, 0.25, energy(ctx, 104)));
      for (let i = 0; i < 8; i++) notes.push(note(i % 4 === 3 ? DRUM.tomMid : DRUM.snare, o + 3 + i * 0.125, 0.1, 60 + i * 7));
      continue;
    }
    if (rollProgress(ctx, bar, 0) >= 0) {
      // The build: quarters, 8ths, 16ths, then 32nds, getting louder.
      let beat = 0;
      while (beat < BEATS_PER_BAR - 0.001) {
        const p = rollProgress(ctx, bar, beat);
        const sub = p < 0.25 ? 1 : p < 0.5 ? 0.5 : p < 0.75 ? 0.25 : 0.125;
        notes.push(note(DRUM.snare, o + beat, Math.min(sub, 0.25) * 0.9, 62 + 60 * p));
        beat += sub;
      }
      continue;
    }
    if (f === "kuthu") {
      const steady = ctx.phase === "intro" || ctx.phase === "outro";
      if (!steady && bar % 4 === 3) {
        // Parai fill: every triplet slot of the bar, growing.
        for (let s = 0; s < 12; s++) notes.push(note(s % 3 === 0 ? DRUM.tomLow : DRUM.tomMid, o + s * T, 0.2, 70 + s * 4));
      } else {
        for (const h of kit.parai) notes.push(note(h.accent ? DRUM.tomLow : DRUM.tomMid, o + h.at, 0.2, energy(ctx, h.accent ? 112 : 84), undefined, 10));
      }
      for (const b of kit.backbeat) notes.push(note(DRUM.clap, o + b, 0.25, energy(ctx, 104), undefined, 8));
      continue;
    }
    for (const b of kit.backbeat) {
      notes.push(note(DRUM.snare, o + b, 0.25, energy(ctx, 112)));
      if (isHook(ctx) || f === "wave") notes.push(note(DRUM.clap, o + b, 0.25, energy(ctx, 96)));
    }
    for (const g of kit.ghosts) notes.push(note(DRUM.rim, o + g, 0.15, energy(ctx, 54), 0.6, 12));
    if (isHook(ctx) && bar % 4 === 3) notes.push(note(DRUM.snare, o + 3.75, 0.2, energy(ctx, 82)));
  }
  return notes;
}

function clubHats(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  const f = flavorOf(ctx);
  const kit = kitOf(ctx);
  const busy = ctx.phase === "groove" || ctx.phase === "peak";
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    if (f === "kuthu") {
      // Shaker in triplets, leaning on the pulses.
      for (let s = 0; s < 12; s++) notes.push(note(DRUM.shaker, o + s * T, 0.1, energy(ctx, s % 3 === 0 ? 90 : 52), s % 3 === 0 ? undefined : 0.9, 10));
      if (isHook(ctx)) notes.push(note(DRUM.hatOpen, o + 3 + T, 0.4, energy(ctx, 80)));
      continue;
    }
    const rate = ctx.phase === "build" && bar >= ctx.lengthBars - 2 ? 0.25 : 0.5;
    const roll = busy && (f === "wave" ? bar % 4 === 3 : bar % 8 === 7);
    for (let t = 0; t < BEATS_PER_BAR - 0.001; t += rate) {
      if (roll && t >= 3) break;
      const accent = f === "grime" ? t % 1 === 0 : t % 1 === 0.5;
      notes.push(note(DRUM.hatClosed, o + t, 0.1, energy(ctx, accent ? 88 : 62), accent ? undefined : 0.95, 10));
    }
    if (roll) {
      const n = kit.roll === "32nd" ? 8 : 6;
      for (let i = 0; i < n; i++) notes.push(note(DRUM.hatClosed, o + 3 + i / n, 0.08, 56 + i * 6));
    }
    if (isHook(ctx) || has(ctx, "hats-open", bar)) {
      for (const at of f === "grime" ? [1.5, 3.5] : [3.5]) notes.push(note(DRUM.hatOpen, o + at, 0.4, energy(ctx, 82)));
    }
  }
  return notes;
}

const BASS_RANGE: Record<Flavor, [number, number]> = { grime: [33, 45], wave: [28, 40], kuthu: [36, 48] };

function clubBass(ctx: PartContext): Note[] {
  const notes: Note[] = [];
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    const o = bar * BEATS_PER_BAR;
    // Hook 2 keeps the hook and swaps the bassline (VIP switch).
    const flavor = has(ctx, "bass-switch", bar) ? club(ctx).switchFlavor : flavorOf(ctx);
    const kit = club(ctx).kits[flavor];
    const [lo, hi] = BASS_RANGE[flavor];
    const root = inBorrow(ctx, bar) && ctx.borrow
      ? fold(ctx.borrow.rootPc, lo, hi)
      : fold(degreePitch(ctx.key, chordAt(ctx, bar), 1), lo, hi);
    const p = rollProgress(ctx, bar, 0);
    if (p >= 0) {
      // Under the roll: one long note, then nothing for the last bar.
      if (bar < ctx.lengthBars - 1) notes.push(note(root, o, BEATS_PER_BAR - 0.1, energy(ctx, 100)));
      continue;
    }
    const kicks = isHook(ctx) ? kit.kickHook : kit.kickVerse;
    if (flavor === "kuthu") {
      kit.parai.filter((h) => h.accent).forEach((h, i) =>
        notes.push(note(i % 2 === 1 ? root + 7 : root, o + h.at, 0.3, energy(ctx, 112))));
      continue;
    }
    if (flavor === "grime") {
      const hits = [...new Set([...kicks, ...kit.bassExtra])].sort((a, b) => a - b);
      hits.forEach((at, i) => {
        const next = hits[i + 1] ?? BEATS_PER_BAR;
        const octave = hits.length > 2 && i === 1 ? 12 : 0;
        notes.push(note(root + octave, o + at, Math.max(0.25, Math.min(1, next - at)) * 0.9, energy(ctx, i === 0 ? 114 : 100)));
      });
      continue;
    }
    // Wave: the 808 follows the kick and holds until the next one. Notes
    // overlap a hair so a synth with glide slides into the next root.
    kicks.forEach((at, i) => {
      const next = kicks[i + 1] ?? BEATS_PER_BAR;
      notes.push(note(root, o + at, next - at + 0.03, energy(ctx, 112)));
    });
  }
  return notes;
}

/** Kuthu chant: the hook's syllables ride the parai, call on bars 1-2, the drums answer on 3-4. */
function clubChops(ctx: PartContext): Note[] {
  const fallback = PART_GENERATORS.chops as (c: PartContext) => Note[];
  if (flavorOf(ctx) !== "kuthu" || (ctx.phase !== "groove" && ctx.phase !== "peak")) return fallback(ctx);
  const notes: Note[] = [];
  const word = ctx.style.chops.word;
  const parai = club(ctx).kits.kuthu.parai;
  for (let bar = 0; bar < ctx.lengthBars; bar++) {
    if (inBorrow(ctx, bar) || bar % 4 >= 2) continue;
    parai.forEach((h, i) =>
      notes.push(note(36 + (word[i % word.length] as number), bar * BEATS_PER_BAR + h.at, 0.3, energy(ctx, h.accent ? 108 : 88))));
  }
  return notes;
}

export const CLUB_GENERATORS: Partial<Record<string, (ctx: PartContext) => Note[]>> = {
  kick: clubKick,
  drums: clubDrums,
  hats: clubHats,
  bass: clubBass,
  chops: clubChops,
};

// ---------------------------------------------------------------------------
// DJ notes
// ---------------------------------------------------------------------------

const KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
// Camelot wheel number per root pitch class.
const MINOR_CAMELOT = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];
const MAJOR_CAMELOT = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];

/** The key the way DJ software shows it: Camelot code plus plain name. Dorian/Phrygian read as minor. */
export function camelot(key: KeyInfo): { code: string; name: string } {
  const minor = key.intervals[2] === 3;
  const root = ((key.root % 12) + 12) % 12;
  return {
    code: `${(minor ? MINOR_CAMELOT : MAJOR_CAMELOT)[root]}${minor ? "A" : "B"}`,
    name: `${KEY_NAMES[root]} ${minor ? "minor" : "major"}`,
  };
}
