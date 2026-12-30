// 5am33r: track roster and section blueprints.
//
// Mood: clear blue sky, parks, fountains, sunlight, a familiar city walk.
// Hopeful but not cheesy. Beauty before impact (usually).

import {
  type Band,
  type Phase,
  type Role,
  type TrackSpec,
} from "./types.js";

// Tempo and band odds live per mode in modes.ts.

/** Colour families double as visual groups (the SDK can't create group tracks). */
export const ROLE_COLOR: Record<Role, number> = {
  kick: 0xd93636,
  drums: 0xe06666,
  hats: 0xf09a9a,
  bass: 0x6a4fc3,
  acid: 0x9b7cf0,
  chords: 0xf6b26b,
  texture: 0x6fa8dc,
  motif: 0xffd966,
  air: 0xfff2a8,
  fx: 0x45b5aa,
  field: 0x7fbf6a,
  vocal: 0xa8d98f,
  chops: 0xff7eb6,
  guide: 0xb7b7b7,
};

export const ROLE_BAND: Record<Role, Band> = {
  kick: "low",
  bass: "low",
  drums: "mid",
  acid: "mid",
  chords: "mid",
  texture: "mid",
  vocal: "mid",
  chops: "mid",
  field: "mid",
  fx: "mid",
  hats: "high",
  motif: "high",
  air: "high",
  guide: "mid",
};

// Drum notes follow the General MIDI layout most Live drum kits use:
// C1 kick, C#1 rim, D1 snare, D#1 clap, F1/G1 toms, F#1 closed hat,
// G#1 pedal hat (shaker-ish), A#1 open hat, D#2 ride.
export const DRUM = {
  kick: 36,
  rim: 37,
  snare: 38,
  clap: 39,
  tomLow: 41,
  hatClosed: 42,
  tomMid: 43,
  shaker: 44,
  hatOpen: 46,
  ride: 51,
} as const;

/**
 * Plain names for what each track plays, ordered low to high by family
 * (drums, bass, harmony, top, FX, vocals, audio). Colours share a family
 * too: select one and press Cmd+G to group it.
 */
export const TRACKS: TrackSpec[] = [
  {
    name: "Kick",
    role: "kick",
    kind: "midi",
    color: ROLE_COLOR.kick,
    drumPads: [{ note: 36, label: "kick" }],
    effects: [],
    todo: "drag a kick sample onto the C1 pad",
  },
  {
    name: "Drums",
    role: "drums",
    kind: "midi",
    color: ROLE_COLOR.drums,
    drumPads: [
      { note: 37, label: "rim" },
      { note: 38, label: "snare" },
      { note: 39, label: "clap" },
      { note: 41, label: "low tom / perc" },
      { note: 43, label: "high tom / perc" },
    ],
    effects: [],
    sends: [0.12, 0],
    todo: "drag samples onto the pads: C#1 rim, D1 snare, D#1 clap, F1/G1 toms or perc",
  },
  {
    name: "Hats",
    role: "hats",
    kind: "midi",
    color: ROLE_COLOR.hats,
    drumPads: [
      { note: 42, label: "closed hat" },
      { note: 44, label: "shaker" },
      { note: 46, label: "open hat" },
      { note: 51, label: "ride" },
    ],
    effects: [],
    pan: 0.15,
    sends: [0.08, 0.05],
    todo: "drag samples onto the pads: F#1 closed hat, G#1 shaker, A#1 open hat, D#2 ride",
  },
  {
    name: "Bass",
    role: "bass",
    kind: "midi",
    color: ROLE_COLOR.bass,
    instrument: "Drift",
    effects: ["Saturator"],
  },
  {
    name: "Acid",
    role: "acid",
    kind: "midi",
    color: ROLE_COLOR.acid,
    instrument: "Drift",
    effects: [],
    sends: [0.12, 0.2],
  },
  {
    name: "Chords",
    role: "chords",
    kind: "midi",
    color: ROLE_COLOR.chords,
    instrument: "Electric",
    effects: [],
    sends: [0.3, 0.08],
  },
  {
    name: "Pad",
    role: "texture",
    kind: "midi",
    color: ROLE_COLOR.texture,
    instrument: "Wavetable",
    effects: [],
    sends: [0.5, 0],
  },
  {
    name: "Lead",
    role: "motif",
    kind: "midi",
    color: ROLE_COLOR.motif,
    instrument: "Operator",
    effects: [],
    sends: [0.25, 0.25],
    pan: -0.1,
  },
  {
    name: "Arp",
    role: "air",
    kind: "midi",
    color: ROLE_COLOR.air,
    instrument: "Meld",
    effects: [],
    sends: [0.45, 0.2],
    pan: 0.25,
  },
  {
    name: "FX",
    role: "fx",
    kind: "midi",
    color: ROLE_COLOR.fx,
    drumPads: [
      { note: 36, label: "impact" },
      { note: 48, label: "riser" },
      { note: 50, label: "reverse swell" },
      { note: 52, label: "tape stop" },
    ],
    effects: [],
    sends: [0.35, 0.1],
    todo: "drag samples onto the pads: C1 impact, C2 riser, D2 reverse swell, E2 tape stop",
  },
  {
    name: "Vocal Chops",
    role: "chops",
    kind: "midi",
    color: ROLE_COLOR.chops,
    instrument: "Simpler",
    effects: [],
    sends: [0.25, 0.25],
    pan: 0.05,
    todo: "drag a vocal into the Simpler and switch it to Slice mode: slices play from C1 up",
  },
  {
    name: "Field Recording",
    role: "field",
    kind: "audio",
    color: ROLE_COLOR.field,
    effects: [],
    sends: [0.4, 0],
    todo: "drag in a recording: park, fountain, your city walk",
  },
  {
    name: "Vocal",
    role: "vocal",
    kind: "audio",
    color: ROLE_COLOR.vocal,
    effects: [],
    sends: [0.25, 0.3],
    todo: "drag in a voice memo or a vocal",
  },
];

export function trackFor(role: Role): TrackSpec {
  const t = TRACKS.find((track) => track.role === role);
  if (!t) throw new Error(`No track for role ${role}`);
  return t;
}

export type SectionBlueprint = {
  id: string;
  name: string;
  phase: Phase;
  /** Allowed lengths in bars (multiples of 4, odd phrase lengths on purpose). */
  lengths: number[];
  mood: string;
  /** 0..1, drives velocity, density and how much moves stack up. */
  intensity: number;
  /** Roles that always play. */
  roles: Role[];
  /** Roles that may play, with their chance. */
  maybe?: Partial<Record<Role, number>>;
  /** Fraction of the section after which a role comes in (default 0). */
  enters?: Partial<Record<Role, number>>;
  /** Fraction of the section after which a role leaves (default: plays to the end). */
  exits?: Partial<Record<Role, number>>;
  /** Alternative names and moods, picked per run so no two tracks read the same. */
  altNames?: string[];
  altMoods?: string[];
  /** Bass mode: a drop (impact on bar 1, riser before it). */
  drop?: boolean;
  /** Bass mode: the hook must come back identical, so no moves that rewrite the tune. */
  lockHook?: boolean;
  /** Bass mode: DJ intro/outro, kept steady for mixing (no fills, no automation). */
  steady?: boolean;
};

/**
 * Instruments rotate per run (first entry = the device loaded first on the
 * track). Built-in Live devices only; the SDK can't load plug-ins.
 */
export const INSTRUMENT_POOLS: Partial<Record<Role, string[]>> = {
  bass: ["Drift", "Operator", "Analog"],
  acid: ["Drift", "Analog", "Wavetable"],
  chords: ["Electric", "Meld", "Wavetable", "Analog", "Collision"],
  texture: ["Wavetable", "Meld", "Drift", "Analog"],
  motif: ["Operator", "Collision", "Tension", "Electric", "Meld"],
  air: ["Meld", "Collision", "Operator", "Wavetable"],
};

export const BLUEPRINTS: Record<string, SectionBlueprint> = {
  "first-light": {
    id: "first-light",
    name: "First Light",
    phase: "intro",
    lengths: [16],
    mood: "first light over the park, nobody is awake yet",
    intensity: 0.15,
    roles: ["texture", "field", "motif"],
    maybe: { air: 0.6 },
    enters: { motif: 0.5 },
    altNames: ["Blue Hour", "Before the City", "Morning Haze", "Empty Streets"],
    altMoods: ["the city still asleep, birds before cars", "cold air, warm light coming", "the sky turns from grey to blue"],
  },
  "park-walk": {
    id: "park-walk",
    name: "Park Walk",
    phase: "build",
    lengths: [16, 20, 24, 32],
    mood: "a familiar walk, sun on your face",
    intensity: 0.3,
    roles: ["texture", "hats", "drums", "field", "chords", "kick"],
    maybe: { chops: 0.25, air: 0.5 },
    enters: { chords: 0.5, kick: 0.5 },
    altNames: ["Park Walk", "Side Streets", "Tram Window", "Canal Path"],
    altMoods: ["a familiar walk, sun on your face", "watching the city wake up through glass", "footsteps finding a rhythm"],
  },
  fountains: {
    id: "fountains",
    name: "Fountains",
    phase: "build",
    lengths: [12, 16, 24],
    mood: "fountains catching light, the hook shows its face",
    intensity: 0.45,
    roles: ["texture", "chords", "hats", "drums", "motif", "kick"],
    maybe: { chops: 0.4, air: 0.7, vocal: 0.5 },
    altNames: ["Fountains", "Pigeons Scatter", "Glass Facades", "Market Noise"],
    altMoods: ["light bouncing off water, the hook shows its face", "everything glitters for a second", "people everywhere, you smile at a stranger"],
  },
  crossing: {
    id: "crossing",
    name: "Bridge Crossing",
    phase: "build",
    lengths: [12, 16],
    mood: "the acid peeks in before the bass dares to",
    intensity: 0.5,
    roles: ["texture", "chords", "hats", "drums", "acid", "kick"],
    maybe: { chops: 0.5, motif: 0.5, air: 0.5 },
    enters: { acid: 0.25 },
    altNames: ["Bridge Crossing", "Wind on the River", "Overpass"],
    altMoods: ["the acid peeks in before the bass dares to", "a squelch in the distance, something is coming"],
  },
  ground: {
    id: "ground",
    name: "Ground Arrives",
    phase: "groove",
    lengths: [16],
    mood: "the ground arrives, finally something to stand on",
    intensity: 0.65,
    roles: ["kick", "bass", "chords", "hats", "drums", "texture"],
    maybe: { chops: 0.6, motif: 0.6, acid: 0.4 },
    altNames: ["Ground Arrives", "Feet on Concrete", "The Floor"],
    altMoods: ["the ground arrives, finally something to stand on", "the bass you have been waiting for"],
  },
  sunlight: {
    id: "sunlight",
    name: "Sunlight",
    phase: "groove",
    lengths: [24, 28, 32],
    mood: "full sunlight, the acid and the hook talk to each other",
    intensity: 0.8,
    roles: ["kick", "bass", "acid", "chords", "hats", "drums", "motif"],
    maybe: { chops: 0.85, air: 0.6, vocal: 0.7, texture: 0.5 },
    altNames: ["Sunlight", "High Noon", "Rooftops", "Full Bloom"],
    altMoods: ["full sunlight, the acid and the hook talk", "heat on the rooftops, bodies moving", "everything in colour"],
  },
  "held-breath": {
    id: "held-breath",
    name: "Held Breath",
    phase: "breakdown",
    lengths: [12, 16, 24],
    mood: "held breath: same hook, new floor under it",
    intensity: 0.35,
    roles: ["texture", "chords", "motif", "air", "field"],
    maybe: { chops: 0.5, hats: 0.4, vocal: 0.5 },
    altNames: ["Held Breath", "Cloud Shadow", "Underpass", "Quiet Bench"],
    altMoods: ["held breath: same hook, new floor under it", "a cloud passes, everything goes soft", "the echo under the bridge"],
  },
  "tape-dream": {
    id: "tape-dream",
    name: "Tape Dream",
    phase: "breakdown",
    lengths: [8, 12, 16],
    mood: "a tape dream, the city melts for a moment",
    intensity: 0.25,
    roles: ["texture", "air", "motif", "field"],
    altNames: ["Tape Dream", "Heat Haze", "Wobble", "Daydream"],
    altMoods: ["a tape dream, the city melts for a moment", "the air shimmers and bends"],
    maybe: { chops: 0.4 },
  },
  moment: {
    id: "moment",
    name: "The Moment",
    phase: "peak",
    lengths: [32],
    mood: "the moment, everything you held back",
    intensity: 1,
    roles: ["kick", "bass", "acid", "chords", "hats", "drums", "motif", "air", "texture"],
    maybe: { chops: 0.9, vocal: 0.8 },
    altNames: ["The Moment", "Sunburst", "Arms Up", "Everything at Once"],
    altMoods: ["the moment, everything you held back", "the reason you came out today"],
  },
  "second-wind": {
    id: "second-wind",
    name: "Second Wind",
    phase: "peak",
    lengths: [16, 20, 24],
    mood: "second wind, one more time with feeling",
    intensity: 0.9,
    roles: ["kick", "bass", "acid", "chords", "hats", "drums", "motif"],
    maybe: { chops: 0.9, air: 0.6, vocal: 0.6 },
    altNames: ["Second Wind", "One More Time", "Encore"],
    altMoods: ["second wind, one more time with feeling", "nobody wants to leave yet"],
  },
  afterglow: {
    id: "afterglow",
    name: "Afterglow",
    phase: "groove",
    lengths: [8, 12, 16],
    mood: "afterglow, still dancing, the hook hums along",
    intensity: 0.6,
    roles: ["kick", "bass", "chords", "hats", "drums", "motif", "texture"],
    maybe: { chops: 0.7, acid: 0.3, air: 0.5 },
    altNames: ["Afterglow", "Golden Hour", "Still Dancing"],
    altMoods: ["afterglow, still dancing, the hook hums along", "orange light, tired and happy"],
  },
  "walk-home": {
    id: "walk-home",
    name: "Walk Home",
    phase: "outro",
    lengths: [16, 20, 24, 32],
    mood: "walking home, it was a good day",
    intensity: 0.25,
    roles: ["texture", "chords", "motif", "hats", "field", "kick", "bass"],
    exits: { kick: 0.5, bass: 0.5 },
    maybe: { chops: 0.3, air: 0.5 },
    altNames: ["Walk Home", "Last Tram", "Streetlights On", "Long Way Round"],
    altMoods: ["walking home, it was a good day", "streetlights flicker on, you hum the hook", "taking the long way so it lasts"],
  },

  // --- Bass mode: a song with verses and hooks, phrased for DJs -------------
  "dj-intro": {
    id: "dj-intro",
    name: "Intro",
    phase: "intro",
    lengths: [16, 32],
    mood: "drums only from bar 1, so a DJ can mix it in",
    intensity: 0.6,
    roles: ["kick", "drums", "hats"],
    steady: true,
  },
  "verse-1": {
    id: "verse-1",
    name: "Verse 1",
    phase: "groove",
    lengths: [16, 24, 32],
    mood: "your bars: drums and bass, the mids left free for the voice",
    intensity: 0.7,
    roles: ["kick", "drums", "hats", "bass", "vocal"],
    maybe: { chords: 0.5, texture: 0.4 },
  },
  "verse-2": {
    id: "verse-2",
    name: "Verse 2",
    phase: "groove",
    lengths: [16, 24, 32],
    mood: "second verse, the beat knows the room now",
    intensity: 0.75,
    roles: ["kick", "drums", "hats", "bass", "vocal"],
    maybe: { chords: 0.7, texture: 0.4, acid: 0.4 },
  },
  "pre-hook": {
    id: "pre-hook",
    name: "Pre-Hook",
    phase: "build",
    lengths: [8, 16],
    mood: "the snare rolls, everyone knows what's coming",
    intensity: 0.65,
    roles: ["kick", "drums", "hats", "bass", "chords", "chops", "vocal"],
    maybe: { texture: 0.6 },
  },
  "hook-1": {
    id: "hook-1",
    name: "Hook",
    phase: "peak",
    lengths: [16],
    mood: "the drop: the hook people sing back",
    intensity: 1,
    roles: ["kick", "drums", "hats", "bass", "motif", "chops", "chords", "vocal"],
    maybe: { texture: 0.5, acid: 0.3 },
    drop: true,
    lockHook: true,
  },
  "hook-2": {
    id: "hook-2",
    name: "Hook 2",
    phase: "peak",
    lengths: [16],
    mood: "same hook, new bassline under it",
    intensity: 1,
    roles: ["kick", "drums", "hats", "bass", "motif", "chops", "chords", "vocal"],
    maybe: { texture: 0.5, air: 0.4, acid: 0.3 },
    drop: true,
    lockHook: true,
  },
  "switch-up": {
    id: "switch-up",
    name: "Switch-Up",
    phase: "groove",
    lengths: [8, 16],
    mood: "the groove flips",
    intensity: 0.9,
    roles: ["kick", "drums", "hats", "bass", "chops"],
  },
  "hook-final": {
    id: "hook-final",
    name: "Final Hook",
    phase: "peak",
    lengths: [16, 32],
    mood: "last time, everything, the whole room sings",
    intensity: 1,
    roles: ["kick", "drums", "hats", "bass", "motif", "chops", "chords", "vocal"],
    maybe: { texture: 0.6, air: 0.8, acid: 0.3 },
    drop: true,
    lockHook: true,
  },
  "dj-outro": {
    id: "dj-outro",
    name: "Outro",
    phase: "outro",
    lengths: [16, 32],
    mood: "the tune leaves, the drums stay for the DJ to mix out",
    intensity: 0.6,
    roles: ["kick", "drums", "hats", "bass", "motif", "chops"],
    exits: { bass: 0.25, motif: 0.5, chops: 0.5 },
    steady: true,
  },
};
