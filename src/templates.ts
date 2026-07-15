import {
  type GenreTemplate,
  type TrackTemplate,
  type TransitionRule,
  TRANSITION_TIMER_TRACK,
  SCENE_NOTES_TRACK,
} from "./types.js";

// The two dedicated guide lanes that every genre includes.
const TIMER_TRACK: TrackTemplate = {
  name: TRANSITION_TIMER_TRACK,
  role: "timer",
  optional: false,
};
const NOTES_TRACK: TrackTemplate = {
  name: SCENE_NOTES_TRACK,
  role: "guide",
  optional: false,
};

// Default transition cadence. `offsetFromEndBars` is measured back from the end
// of each section. For a 16-bar section these resolve to bars 9, 13, 15 and 16
// (1-based), matching the brief's example timer markers. The exact wording of
// the "prepare transition" event is varied by the seeded RNG in the generator.
const DEFAULT_TRANSITIONS: TransitionRule[] = [
  { offsetFromEndBars: 8, instruction: "add small element", targetTrackRole: "texture" },
  { offsetFromEndBars: 4, instruction: "prepare transition" },
  { offsetFromEndBars: 2, instruction: "fill / FX / mute" },
  { offsetFromEndBars: 1, instruction: "launch next scene" },
];

// ---------------------------------------------------------------------------
// 1. Ambient UKG
// ---------------------------------------------------------------------------
const AMBIENT_UKG: GenreTemplate = {
  id: "ambient-ukg",
  name: "Ambient UKG",
  bpmRange: [124, 132],
  defaultBpm: 128,
  phraseLengthBars: 16,
  energyCurve: "wave",
  tracks: [
    { name: "Texture / Field Recording", role: "texture", optional: false },
    { name: "Kick / Low Pulse", role: "drums", optional: false },
    { name: "UKG Breaks", role: "drums", optional: false },
    { name: "Hats / Shuffle", role: "drums", optional: true },
    { name: "Bass", role: "bass", optional: false },
    { name: "Warm Chords", role: "chords", optional: false },
    { name: "Vocal Chops", role: "vocal", optional: true },
    { name: "FX / Wash", role: "fx", optional: true },
    TIMER_TRACK,
    NOTES_TRACK,
  ],
  sections: [
    {
      name: "Open Texture",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture"],
      requiredElements: ["texture"],
      position: "intro",
    },
    {
      name: "Soft Pulse",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums"],
      requiredElements: ["texture", "drums"],
      position: "middle",
    },
    {
      name: "Breaks Enter",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums", "fx"],
      requiredElements: ["texture", "drums"],
      position: "middle",
    },
    {
      name: "Bass Arrival",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords"],
      requiredElements: ["bass", "drums", "chords"],
      position: "middle",
    },
    {
      name: "Emotional Motif",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "melody", "vocal"],
      requiredElements: ["chords"],
      position: "middle",
    },
    {
      name: "Breakdown",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture", "chords"],
      position: "middle",
    },
    {
      name: "UKG Return",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords", "vocal", "fx"],
      requiredElements: ["drums", "bass", "chords"],
      position: "middle",
    },
    {
      name: "Outro Walk Home",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture"],
      position: "outro",
    },
  ],
  transitionRules: DEFAULT_TRANSITIONS,
};

// ---------------------------------------------------------------------------
// 2. Deep House - slowly layer drums, bass, chords, hook, breakdown, return.
// ---------------------------------------------------------------------------
const DEEP_HOUSE: GenreTemplate = {
  id: "deep-house",
  name: "Deep House",
  bpmRange: [118, 124],
  defaultBpm: 122,
  phraseLengthBars: 16,
  energyCurve: "slow-build",
  tracks: [
    { name: "Atmosphere", role: "texture", optional: false },
    { name: "Kick", role: "drums", optional: false },
    { name: "Hats / Perc", role: "drums", optional: true },
    { name: "Bass", role: "bass", optional: false },
    { name: "Chords", role: "chords", optional: false },
    { name: "Hook / Lead", role: "melody", optional: true },
    { name: "Vocal", role: "vocal", optional: true },
    { name: "FX", role: "fx", optional: true },
    TIMER_TRACK,
    NOTES_TRACK,
  ],
  sections: [
    {
      name: "Intro Atmosphere",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture", "fx"],
      requiredElements: ["texture"],
      position: "intro",
    },
    {
      name: "Drums Layer In",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums"],
      requiredElements: ["drums"],
      position: "middle",
    },
    {
      name: "Bass Groove",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums", "bass"],
      requiredElements: ["drums", "bass"],
      position: "middle",
    },
    {
      name: "Chords Enter",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords"],
      requiredElements: ["drums", "bass", "chords"],
      position: "middle",
    },
    {
      name: "Hook",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["drums", "bass", "chords", "melody", "vocal"],
      requiredElements: ["drums", "bass", "chords"],
      position: "middle",
    },
    {
      name: "Breakdown",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture", "chords"],
      position: "middle",
    },
    {
      name: "Full Groove Return",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords", "melody", "vocal", "fx"],
      requiredElements: ["drums", "bass", "chords"],
      position: "middle",
    },
    {
      name: "Outro",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums", "fx"],
      requiredElements: ["drums"],
      position: "outro",
    },
  ],
  transitionRules: DEFAULT_TRANSITIONS,
};

// ---------------------------------------------------------------------------
// 3. Ambient House - longer texture-led sections, fewer hard drops.
// ---------------------------------------------------------------------------
const AMBIENT_HOUSE: GenreTemplate = {
  id: "ambient-house",
  name: "Ambient House",
  bpmRange: [108, 124],
  defaultBpm: 116,
  phraseLengthBars: 16,
  energyCurve: "ambient-drift",
  tracks: [
    { name: "Pad Texture", role: "texture", optional: false },
    { name: "Field Recording", role: "texture", optional: true },
    { name: "Soft Drums", role: "drums", optional: false },
    { name: "Bass", role: "bass", optional: false },
    { name: "Warm Chords", role: "chords", optional: false },
    { name: "Melodic Motif", role: "melody", optional: true },
    { name: "FX / Wash", role: "fx", optional: true },
    TIMER_TRACK,
    NOTES_TRACK,
  ],
  sections: [
    {
      name: "Deep Texture",
      minBars: 32,
      maxBars: 64,
      allowedElements: ["texture"],
      requiredElements: ["texture"],
      position: "intro",
    },
    {
      name: "Warm Chords Bloom",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "chords"],
      requiredElements: ["texture", "chords"],
      position: "middle",
    },
    {
      name: "Soft Drums",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "drums", "chords"],
      requiredElements: ["texture", "drums"],
      position: "middle",
    },
    {
      name: "Bass Drift",
      minBars: 32,
      maxBars: 64,
      allowedElements: ["texture", "drums", "bass", "chords"],
      requiredElements: ["bass", "drums", "chords"],
      position: "middle",
    },
    {
      name: "Melodic Float",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "chords", "melody"],
      requiredElements: ["texture", "chords"],
      position: "middle",
    },
    {
      name: "Ambient Breakdown",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture", "chords"],
      position: "middle",
    },
    {
      name: "Gentle Groove Return",
      minBars: 32,
      maxBars: 64,
      allowedElements: ["texture", "drums", "bass", "chords", "melody", "fx"],
      requiredElements: ["drums", "bass", "chords"],
      position: "middle",
    },
    {
      name: "Dissolve",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture"],
      position: "outro",
    },
  ],
  transitionRules: DEFAULT_TRANSITIONS,
};

// ---------------------------------------------------------------------------
// 4. Breakbeat - more drum variation, shorter switch sections.
// ---------------------------------------------------------------------------
const BREAKBEAT: GenreTemplate = {
  id: "breakbeat",
  name: "Breakbeat",
  bpmRange: [126, 140],
  defaultBpm: 132,
  phraseLengthBars: 16,
  energyCurve: "drop-focused",
  tracks: [
    { name: "Atmosphere", role: "texture", optional: true },
    { name: "Break 1", role: "drums", optional: false },
    { name: "Break 2", role: "drums", optional: true },
    { name: "Bass", role: "bass", optional: false },
    { name: "Chords / Stab", role: "chords", optional: true },
    { name: "Lead", role: "melody", optional: true },
    { name: "Vocal", role: "vocal", optional: true },
    { name: "FX", role: "fx", optional: true },
    TIMER_TRACK,
    NOTES_TRACK,
  ],
  sections: [
    {
      name: "Intro Build",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "fx"],
      requiredElements: ["texture"],
      position: "intro",
    },
    {
      name: "Break Drop",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["drums", "bass", "fx"],
      requiredElements: ["drums", "bass"],
      position: "middle",
    },
    {
      name: "Switch A",
      minBars: 8,
      maxBars: 16,
      allowedElements: ["texture", "drums", "fx"],
      requiredElements: ["drums"],
      position: "middle",
    },
    {
      name: "Bass Stab",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["drums", "bass", "chords"],
      requiredElements: ["drums", "bass", "chords"],
      position: "middle",
    },
    {
      name: "Switch B",
      minBars: 8,
      maxBars: 16,
      allowedElements: ["drums", "bass", "fx"],
      requiredElements: ["drums"],
      position: "middle",
    },
    {
      name: "Breakdown",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["chords"],
      position: "middle",
    },
    {
      name: "Double Time Return",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords", "melody", "vocal", "fx"],
      requiredElements: ["drums", "bass"],
      position: "middle",
    },
    {
      name: "Outro Switch",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums", "fx"],
      requiredElements: ["drums"],
      position: "outro",
    },
  ],
  transitionRules: DEFAULT_TRANSITIONS,
};

// ---------------------------------------------------------------------------
// 5. 5am33r Mode - clear blue sky, parks, fountains, sunlight, a familiar city
//    walk; hopeful but not cheesy. Bass arrives late; never overcrowd the open.
// ---------------------------------------------------------------------------
const FIVE_AM_33ER: GenreTemplate = {
  id: "5am33r",
  name: "5am33r Mode",
  bpmRange: [118, 132],
  defaultBpm: 128,
  phraseLengthBars: 16,
  energyCurve: "wave",
  mood:
    "clear blue sky, parks, fountains, sunlight, a familiar city walk, " +
    "emotional escape, hopeful but not cheesy",
  tracks: [
    { name: "Sky Texture", role: "texture", optional: false },
    { name: "Field Recording", role: "texture", optional: true },
    { name: "Soft Drums", role: "drums", optional: false },
    { name: "UKG / Break Lift", role: "drums", optional: true },
    { name: "Warm Chords", role: "chords", optional: false },
    { name: "Emotional Motif", role: "melody", optional: true },
    { name: "Vocal", role: "vocal", optional: true },
    { name: "Bass", role: "bass", optional: false },
    { name: "FX / Wash", role: "fx", optional: true },
    TIMER_TRACK,
    NOTES_TRACK,
  ],
  sections: [
    {
      name: "Sky Texture",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture"],
      requiredElements: ["texture"],
      mood: "clear blue sky, do not overcrowd",
      position: "intro",
    },
    {
      name: "Soft Drums Enter",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums"],
      requiredElements: ["texture", "drums"],
      mood: "gentle motion, a walk begins",
      position: "middle",
    },
    {
      name: "Warm Chords",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture", "drums", "chords"],
      requiredElements: ["texture", "chords"],
      mood: "beauty before impact",
      position: "middle",
    },
    {
      name: "Bass Enters Late",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "drums", "chords", "bass"],
      requiredElements: ["bass", "drums", "chords"],
      mood: "the ground arrives",
      position: "middle",
    },
    {
      name: "Breakbeat / UKG Lift",
      minBars: 16,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords", "melody", "vocal"],
      requiredElements: ["drums", "bass", "chords"],
      mood: "sunlight, hopeful lift",
      position: "middle",
    },
    {
      name: "Fountain Break",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture", "chords"],
      mood: "fountains, a held breath",
      position: "middle",
    },
    {
      name: "Danceable Return",
      minBars: 32,
      maxBars: 32,
      allowedElements: ["texture", "drums", "bass", "chords", "melody", "vocal", "fx"],
      requiredElements: ["drums", "bass", "chords"],
      mood: "emotional escape, full but warm",
      position: "middle",
    },
    {
      name: "Walk Home Outro",
      minBars: 16,
      maxBars: 16,
      allowedElements: ["texture", "chords", "fx"],
      requiredElements: ["texture", "chords"],
      mood: "familiar city walk home",
      position: "outro",
    },
  ],
  transitionRules: DEFAULT_TRANSITIONS,
};

export const GENRE_TEMPLATES: Record<string, GenreTemplate> = {
  [AMBIENT_UKG.id]: AMBIENT_UKG,
  [DEEP_HOUSE.id]: DEEP_HOUSE,
  [AMBIENT_HOUSE.id]: AMBIENT_HOUSE,
  [BREAKBEAT.id]: BREAKBEAT,
  [FIVE_AM_33ER.id]: FIVE_AM_33ER,
};

/** Genre presets in display order, for the parameter dialog. */
export const GENRE_LIST: GenreTemplate[] = [
  AMBIENT_UKG,
  DEEP_HOUSE,
  AMBIENT_HOUSE,
  BREAKBEAT,
  FIVE_AM_33ER,
];

export function getTemplate(genreId: string): GenreTemplate {
  const template = GENRE_TEMPLATES[genreId];
  if (!template) {
    throw new Error(`Unknown genre preset: "${genreId}"`);
  }
  return template;
}
