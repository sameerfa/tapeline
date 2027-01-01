// Pure data model for Tapeline (5am33r edition). Nothing in this file touches
// the Ableton SDK, so the whole engine can be unit-tested without Live.

import { type Liberties } from "./liberties.js";
import { type Mode } from "./modes.js";
import { type MidiBook } from "./midiBook.js";

/** Beats per bar. The SDK exposes no time-signature setter, so we assume 4/4. */
export const BEATS_PER_BAR = 4;

/** Musical job of a track. Drives note generation, colour and mix notes. */
export type Role =
  | "kick"
  | "drums"
  | "hats"
  | "bass"
  | "acid"
  | "chords"
  | "texture"
  | "motif"
  | "air"
  | "fx"
  | "field"
  | "vocal"
  | "chops"
  | "guide";

/** Rough frequency territory, used for the full-spectrum rule and mix notes. */
export type Band = "low" | "mid" | "high";

/** Where a section sits on the emotional arc. */
export type Phase = "intro" | "build" | "groove" | "breakdown" | "peak" | "outro";

/** The artists Tapeline borrows techniques from (inspired by, never copied). */
export type Influence =
  | "Four Tet"
  | "Floating Points"
  | "Aphex Twin"
  | "Paul Kalkbrenner"
  | "Stockhausen"
  | "Fred again.."
  | "Skrillex"
  | "Grime"
  | "Wave"
  | "Kuthu"
  | "5am33r";

/** A MIDI note, timed in beats relative to the start of its clip. */
export type Note = {
  pitch: number;
  startTime: number;
  duration: number;
  velocity: number;
  /** 0..1 chance the note plays on each pass (Live note probability). */
  probability?: number;
  /** Random velocity spread Live applies on each pass. */
  velocityDeviation?: number;
};

export type TrackSpec = {
  name: string;
  role: Role;
  kind: "midi" | "audio";
  color: number;
  /**
   * The sound source: a built-in Live synth, or "Simpler" for sample tracks.
   * Left out when you load your own synths (Serum, Diva...).
   */
  instrument?: string;
  /** Sample drop zone: a Drum Rack with an empty Simpler on each of these pads. */
  drumPads?: { note: number; label: string }[];
  /**
   * Audio effects, loaded after the instrument. Kept separate on purpose:
   * effects and automation never depend on which synth plays the track.
   */
  effects: string[];
  /** -1 (left) .. 1 (right). */
  pan?: number;
  /** Send levels 0..1 to return A (reverb) and B (delay) of a default Live set. */
  sends?: [number, number];
  /** What the user still has to drop in (samples, kit). Shown in the summary. */
  todo?: string;
};

export type ClipSpec = {
  trackName: string;
  /** Bar offset from the start of the arrangement (0-based). */
  startBar: number;
  lengthBars: number;
  name: string;
  color: number;
  notes: Note[];
};

export type MoveKind =
  | "kick-drop"
  | "ratchet-fill"
  | "halftime"
  | "silence-gap"
  | "hats-open"
  | "perc-3-over-4"
  | "chord-stabs"
  | "motif-octave"
  | "motif-answer"
  | "bass-octave-bounce"
  | "acid-mutate"
  | "pointillism"
  | "strip-to-motif"
  | "texture-swap"
  | "vocal-chop"
  | "chop-stutter"
  | "delay-throw"
  | "reverse-swell"
  | "riser"
  | "impact"
  | "tape-stop"
  | "false-drop"
  | "build-roll"
  | "chant-gap"
  | "bass-switch";

/** Something that changes at a given bar. Moves also change the notes. */
export type Move = {
  kind: MoveKind;
  /** Absolute bar (0-based). */
  bar: number;
  bars: number;
  label: string;
  influence: Influence;
  sectionIndex: number;
};

/** A written automation instruction (the SDK cannot draw envelopes). */
export type AutomationMove = {
  /** Absolute bar (0-based). */
  startBar: number;
  lengthBars: number;
  /** Which track to draw on. */
  trackName: string;
  /** Device + parameter in plain words, e.g. "Auto Filter cutoff". */
  target: string;
  /** Shape, e.g. "200 Hz -> 3 kHz, exponential". */
  shape: string;
  influence?: Influence;
};

export type CueMarker = {
  /** Absolute bar (0-based). */
  bar: number;
  name: string;
};

export type KeyInfo = {
  /** 0 (C) .. 11 (B). */
  root: number;
  /** Semitone offsets of a 7-note scale. */
  intervals: number[];
  modeName: string;
  /** e.g. "D Dorian". */
  label: string;
  /** True when taken from Live's Scale Mode. */
  fromLive: boolean;
};

export type GeneratedSection = {
  index: number;
  id: string;
  name: string;
  phase: Phase;
  startBar: number;
  lengthBars: number;
  mood: string;
  intensity: number;
  roles: Role[];
  /** A drop (Bass mode hooks). */
  drop?: boolean;
};

export type JamClip = {
  trackName: string;
  lengthBars: number;
  name: string;
  color: number;
  notes: Note[];
};

export type Summary = {
  seed: string;
  modeName: string;
  journeyName: string;
  journeyDescription: string;
  bpm: number;
  keyLabel: string;
  keyFromLive: boolean;
  totalBars: number;
  durationLabel: string;
  momentBar: number;
  momentRatio: number;
  /** Chords from outside the scale, and where they land. */
  borrowedChords: { label: string; bar: number }[];
  /** Conventions this run chose to break, in plain words. */
  libertiesTaken: string[];
  movesCount: number;
  automationCount: number;
  influences: { influence: Influence; moves: number }[];
  todos: { track: string; todo: string }[];
  sections: { name: string; startBar: number; lengthBars: number; mood: string }[];
};

/** What a DJ needs to know before loading the track (Bass mode). */
export type DjNotes = {
  /** Camelot code, e.g. "7A". */
  camelot: string;
  /** e.g. "D minor". */
  keyName: string;
  /** Bars at the start with only drums (kick, drums, hats). */
  introDrumBars: number;
  /** Bars at the end with only drums. */
  outroDrumBars: number;
  /** Start bars of every drop (0-based). */
  drops: number[];
  fileName: string;
};

export type GeneratedSet = {
  seed: string;
  mode: Mode;
  instruments: "live" | "own";
  bpm: number;
  key: KeyInfo;
  journeyId: string;
  totalBars: number;
  tracks: TrackSpec[];
  sections: GeneratedSection[];
  clips: ClipSpec[];
  moves: Move[];
  automation: AutomationMove[];
  /** Mix moves per section, shown on the cue sheet. */
  mixNotes: { sectionIndex: number; text: string }[];
  cueMarkers: CueMarker[];
  jam: { sceneName: string; clips: JamClip[] };
  /** Roles in this run's band, e.g. no acid, no sparkle. */
  band: Role[];
  /** Which conventions this run follows or breaks. */
  liberties: Liberties;
  /** Human-readable groove recipe, e.g. "2-step kick · walking bass · ...". */
  styleLabel: string;
  /** Instruments picked for this run, e.g. "Keys: Meld · Bass: Analog". */
  palette: string;
  /** Main 4-chord progression as scale degrees (0-based). */
  progression: number[];
  summary: Summary;
  /** Bass mode: DJ notes for the cue sheet. */
  dj?: DjNotes;
  /** Bass mode: the flavour of verses/hooks and of the switch-up. */
  flavors?: { main: string; switchTo: string };
  /** What came from your MIDI packs this run. */
  fromMidi?: { progression?: string; bassline?: string };
  /** Track title (from the LLM judge, when it ran). */
  title?: string;
  /** The LLM judge's pick, when it ran: which model, and why. */
  judge?: { model: string; why?: string };
};

/** What the extension passes into the pure generator. */
export type TapelineParams = {
  /** Fresh per run unless the user pastes one back in to recall a result. */
  seed: string;
  /** Live's current scale, when Scale Mode is on. */
  liveScale?: { root: number; intervals: number[]; name: string };
  /** Calm, Banger or Bass. Left out = the seed picks Calm or Banger. */
  mode?: Mode;
  /** "live": Tapeline picks built-in synths. "own": synth tracks stay empty for yours. */
  instruments?: "live" | "own";
  /** Typed into the dialog. Wins over Live's scale and the seed. */
  bpm?: number;
  key?: { root?: number; mode?: string };
  /** Progressions and bass grooves from your MIDI packs. */
  midiBook?: MidiBook;
  /** Overrides the seed's pick from the book (the LLM judge's choice), by id. */
  picks?: { progression?: string };
};
