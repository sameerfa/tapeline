// Pure data model for Tapeline. Nothing in this file touches the Ableton
// SDK, so it can be imported and unit-tested without Live.

export type EnergyCurve = "slow-build" | "wave" | "drop-focused" | "ambient-drift";

export type ArrangementRecipeId =
  | "slow-burn"
  | "two-peak-journey"
  | "false-drop"
  | "late-bass"
  | "ambient-drift"
  | "club-tool"
  | "breakdown-heavy";

export type TrackBehavior =
  | "anchor"
  | "late-entry"
  | "fills-only"
  | "texture-bed"
  | "drop-impact"
  | "call-response"
  | "transition-helper";

export type SurpriseEventType =
  | "false-drop"
  | "sudden-mute"
  | "texture-bridge"
  | "bass-withheld"
  | "hook-reprise";

export type ArrangementRecipe = {
  id: ArrangementRecipeId;
  name: string;
  description: string;
  energyCurve: EnergyCurve;
  densityCaps: {
    intro: number;
    middle: number;
    peak: number;
    breakdown: number;
    outro: number;
  };
  requiredBehaviors: TrackBehavior[];
  preferredRoles: TrackRole[];
  bassEntryRatio: number;
  surpriseTypes: SurpriseEventType[];
  transitionWords: string[];
  genreWeights?: Partial<Record<string, number>>;
};

export type TrackRole =
  | "drums"
  | "bass"
  | "chords"
  | "melody"
  | "vocal"
  | "fx"
  | "texture"
  | "guide"
  | "timer";

// ---------------------------------------------------------------------------
// Genre template model (as specified in the brief).
// ---------------------------------------------------------------------------

export type TrackTemplate = {
  name: string;
  role: TrackRole;
  optional: boolean;
};

export type SectionRule = {
  name: string;
  minBars: number;
  maxBars: number;
  /** Track roles that MAY appear in this section. */
  allowedElements: TrackRole[];
  /** Track roles that MUST appear in this section. */
  requiredElements: TrackRole[];
  mood?: string;
  /**
   * Structural position. Intro/outro are pinned to the ends and never
   * reordered; middle sections may be reordered by the seeded RNG.
   */
  position?: "intro" | "middle" | "outro";
};

export type TransitionRule = {
  /** How many bars before the end of a section this instruction fires. */
  offsetFromEndBars: number;
  instruction: string;
  targetTrackRole?: TrackRole;
};

export type GenreTemplate = {
  id: string;
  name: string;
  bpmRange: [number, number];
  defaultBpm: number;
  phraseLengthBars: number;
  tracks: TrackTemplate[];
  sections: SectionRule[];
  transitionRules: TransitionRule[];
  energyCurve: EnergyCurve;
  /** Optional human-readable mood/intent shown in the summary report. */
  mood?: string;
};

// ---------------------------------------------------------------------------
// User-supplied parameters (collected from the dialog).
// ---------------------------------------------------------------------------

export type PhraseLengthBars = 8 | 16 | 32;

export type TapelineParams = {
  genreId: string;
  /** Optional requested duration in seconds. If omitted, generation picks one. */
  durationSeconds?: number;
  bpm: number;
  phraseLengthBars: PhraseLengthBars;
  energyCurve: EnergyCurve;
  /** 0-100. Controls how much the seeded RNG varies the output. */
  randomness: number;
  /** Optional seed string for deterministic generation. */
  seed?: string;
};

// ---------------------------------------------------------------------------
// Generated, pure output ("the plan") consumed by the Ableton adapter.
// ---------------------------------------------------------------------------

export type GeneratedTrack = {
  name: string;
  role: TrackRole;
  behavior?: TrackBehavior;
};

export type GeneratedClip = {
  trackName: string;
  /** Bar offset from the start of the arrangement (0-based). */
  startBar: number;
  lengthBars: number;
  name: string;
  /** Live clip color value (see abletonAdapter for encoding notes). */
  color: number;
};

export type TimerEvent = {
  trackName: string;
  /** Absolute bar position in the arrangement (0-based). */
  bar: number;
  instruction: string;
  /** The section this event belongs to, for validation/reporting. */
  sectionIndex: number;
};

export type CueMarker = {
  /** Absolute bar position in the arrangement (0-based). */
  bar: number;
  name: string;
};

export type GeneratedSection = {
  index: number;
  name: string;
  startBar: number;
  lengthBars: number;
  mood?: string;
  /** Roles that actually received a guide clip in this section. */
  activeRoles: TrackRole[];
  recipePhase?: "intro" | "middle" | "peak" | "breakdown" | "outro";
};

export type GeneratedSurpriseEvent = {
  type: SurpriseEventType;
  name: string;
  bar: number;
  sectionIndex: number;
};

export type SummaryReport = {
  genreName: string;
  recipeName: string;
  bpm: number;
  phraseLengthBars: number;
  totalBars: number;
  durationSeconds: number;
  activeTrackRoster: string[];
  surpriseEvents: string[];
  energyCurve: EnergyCurve;
  randomness: number;
  seed: string;
  trackCount: number;
  sectionCount: number;
  clipCount: number;
  timerEventCount: number;
  cueMarkerCount: number;
  sections: { name: string; startBar: number; lengthBars: number }[];
};

export type GeneratedSet = {
  genreId: string;
  bpm: number;
  phraseLengthBars: number;
  totalBars: number;
  tracks: GeneratedTrack[];
  sections: GeneratedSection[];
  clips: GeneratedClip[];
  timerEvents: TimerEvent[];
  cueMarkers: CueMarker[];
  surpriseEvents: GeneratedSurpriseEvent[];
  summary: SummaryReport;
};

/** Fixed track names used for the two dedicated guide lanes. */
export const TRANSITION_TIMER_TRACK = "TRANSITION TIMER";
export const SCENE_NOTES_TRACK = "SCENE NOTES";

/** Beats per bar. The SDK exposes no time-signature setter, so we assume 4/4. */
export const BEATS_PER_BAR = 4;
