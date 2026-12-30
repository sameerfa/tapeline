// Two moods for 5am33r. A mode doesn't add rules: it tilts every coin the
// seed flips (tempo, journey, band, groove, pace) toward a feeling.

import { type Role } from "./types.js";

export type Mode = "calm" | "banger" | "bass";

export type ModeProfile = {
  id: Mode;
  name: string;
  description: string;
  bpmWeights: Record<number, number>;
  journeyWeights: Record<string, number>;
  /** Chance each role makes the band. */
  bandOdds: Partial<Record<Role, number>>;
  /** Scales section intensity (velocity, density). */
  intensityScale: number;
  kickWeights: Record<string, number>;
  bassWeights: Record<string, number>;
  chordWeights: Record<string, number>;
  swing: [number, number];
  moveEveryWeights: Record<number, number>;
  liberties: {
    bassEntry: Record<"late" | "early" | "start", number>;
    kickInBuilds: number;
    peakFourFloor: number;
    silenceBeforeDrop: number;
    intro: number;
    outro: number;
  };
  /** Vocal chops: rhythmic house chops, or long held vocal pads. */
  chopStyle: "rhythmic" | "pad";
  /** Extra 16th shakers in the grooves (the hip-shaking layer). */
  shakerGroove: number;
};

export const MODES: Record<Mode, ModeProfile> = {
  calm: {
    id: "calm",
    name: "Calm",
    description: "Space, warmth, a slow walk. Built to listen to, not to dance to.",
    bpmWeights: { 96: 2, 100: 2, 105: 2, 110: 3, 115: 3, 118: 3, 120: 3, 122: 2, 124: 1 },
    journeyWeights: { "late-bass": 3, "slow-burn": 4, "tape-dream": 4, "two-peaks": 1, "false-drop": 1 },
    bandOdds: {
      kick: 0.7, drums: 0.6, hats: 0.75, bass: 0.9, acid: 0.35, chords: 0.95, texture: 0.95,
      motif: 0.9, air: 0.85, fx: 0.7, field: 0.9, vocal: 0.4, chops: 0.55,
    },
    intensityScale: 0.8,
    kickWeights: { "four on the floor": 2, "2-step": 3, broken: 3, skippy: 1, "half-time": 3, rolling: 1 },
    bassWeights: { rolling: 1, offbeat: 1, syncopated: 2, pulse: 1, walking: 3 },
    chordWeights: { stabs: 1, push: 1, breath: 3, broken: 3, swell: 3 },
    swing: [0.02, 0.05],
    moveEveryWeights: { 4: 0, 8: 3, 16: 2 },
    liberties: {
      bassEntry: { late: 60, early: 25, start: 15 },
      kickInBuilds: 0.35,
      peakFourFloor: 0.35,
      silenceBeforeDrop: 0.4,
      intro: 0.95,
      outro: 0.95,
    },
    chopStyle: "pad",
    shakerGroove: 0.3,
  },
  banger: {
    id: "banger",
    name: "Banger",
    description: "In your face. Hips first, vocals everywhere, drops that land.",
    bpmWeights: { 122: 2, 124: 4, 125: 4, 126: 5, 127: 3, 128: 5, 130: 3, 132: 2, 136: 1, 140: 1 },
    journeyWeights: { "late-bass": 2, "slow-burn": 0, "tape-dream": 1, "two-peaks": 4, "false-drop": 5 },
    bandOdds: {
      kick: 1, drums: 0.95, hats: 0.98, bass: 0.98, acid: 0.55, chords: 0.8, texture: 0.6,
      motif: 0.75, air: 0.4, fx: 0.95, field: 0.3, vocal: 0.8, chops: 0.95,
    },
    intensityScale: 1.15,
    kickWeights: { "four on the floor": 6, "2-step": 2, broken: 1, skippy: 1, "half-time": 0, rolling: 2 },
    bassWeights: { rolling: 4, offbeat: 3, syncopated: 2, pulse: 2, walking: 0 },
    chordWeights: { stabs: 4, push: 3, breath: 1, broken: 1, swell: 0 },
    swing: [0.045, 0.07],
    moveEveryWeights: { 4: 3, 8: 3, 16: 0 },
    liberties: {
      bassEntry: { late: 30, early: 40, start: 30 },
      kickInBuilds: 0.9,
      peakFourFloor: 0.9,
      silenceBeforeDrop: 0.9,
      intro: 0.7,
      outro: 0.75,
    },
    chopStyle: "rhythmic",
    shakerGroove: 0.9,
  },
  // Drums, bass and form come from club.ts and the song blueprints; the
  // fields below only steer what's shared (band, chords, pace).
  bass: {
    id: "bass",
    name: "Bass",
    description: "Grime, wave and kuthu for the club: DJ intro and outro, verses, hooks, drops on the phrase.",
    bpmWeights: { 140: 12, 138: 1, 142: 1, 145: 1, 150: 1 },
    journeyWeights: {},
    bandOdds: {
      kick: 1, drums: 1, hats: 1, bass: 1, acid: 0.15, chords: 0.75, texture: 0.5,
      motif: 1, air: 0.35, fx: 1, field: 0.1, vocal: 0.95, chops: 1,
    },
    intensityScale: 1.15,
    kickWeights: {},
    bassWeights: {},
    chordWeights: {},
    swing: [0, 0.012],
    moveEveryWeights: { 4: 1, 8: 4, 16: 0 },
    liberties: {
      bassEntry: { late: 1, early: 0, start: 0 },
      kickInBuilds: 0.5,
      peakFourFloor: 1,
      silenceBeforeDrop: 0.8,
      intro: 1,
      outro: 1,
    },
    chopStyle: "rhythmic",
    shakerGroove: 0,
  },
};

export function profileFor(mode: Mode): ModeProfile {
  return MODES[mode];
}
