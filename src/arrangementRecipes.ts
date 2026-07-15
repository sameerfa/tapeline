import {
  type ArrangementRecipe,
  type GenreTemplate,
  type SectionRule,
  type TrackBehavior,
  type TrackRole,
  type TrackTemplate,
} from "./types.js";
import { SeededRandom } from "./random.js";

export type PlannedTrack = TrackTemplate & {
  behavior: TrackBehavior;
};

export type RecipePhase = "intro" | "middle" | "peak" | "breakdown" | "outro";

export const ARRANGEMENT_RECIPES: ArrangementRecipe[] = [
  {
    id: "slow-burn",
    name: "Slow Burn",
    description: "A gradual layer-by-layer build with a restrained first half.",
    energyCurve: "slow-build",
    densityCaps: { intro: 2, middle: 3, peak: 5, breakdown: 2, outro: 2 },
    requiredBehaviors: ["anchor", "texture-bed", "late-entry"],
    preferredRoles: ["texture", "drums", "bass", "chords"],
    bassEntryRatio: 0.45,
    surpriseTypes: ["bass-withheld", "hook-reprise"],
    transitionWords: ["filter", "wash", "delay throw", "bass tease"],
    genreWeights: { "deep-house": 3, "ambient-house": 2, "5am33r": 2 },
  },
  {
    id: "two-peak-journey",
    name: "Two Peak Journey",
    description: "Two energetic crests separated by a lower-density reset.",
    energyCurve: "wave",
    densityCaps: { intro: 2, middle: 4, peak: 6, breakdown: 2, outro: 2 },
    requiredBehaviors: ["anchor", "drop-impact", "call-response"],
    preferredRoles: ["drums", "bass", "chords", "melody", "vocal", "fx"],
    bassEntryRatio: 0.3,
    surpriseTypes: ["texture-bridge", "hook-reprise"],
    transitionWords: ["riser", "filter", "texture swap", "drum lift"],
    genreWeights: { "ambient-ukg": 2, "breakbeat": 2, "5am33r": 2 },
  },
  {
    id: "false-drop",
    name: "False Drop",
    description: "Builds toward impact, strips down unexpectedly, then returns.",
    energyCurve: "drop-focused",
    densityCaps: { intro: 2, middle: 4, peak: 6, breakdown: 1, outro: 2 },
    requiredBehaviors: ["anchor", "drop-impact", "transition-helper"],
    preferredRoles: ["drums", "bass", "fx", "texture"],
    bassEntryRatio: 0.35,
    surpriseTypes: ["false-drop", "sudden-mute"],
    transitionWords: ["mute", "fake drop", "riser", "cut drums"],
    genreWeights: { "breakbeat": 4, "ambient-ukg": 2 },
  },
  {
    id: "late-bass",
    name: "Late Bass Arrival",
    description: "Beauty and motion first, low-end payoff later.",
    energyCurve: "wave",
    densityCaps: { intro: 2, middle: 3, peak: 5, breakdown: 2, outro: 2 },
    requiredBehaviors: ["texture-bed", "late-entry", "anchor"],
    preferredRoles: ["texture", "chords", "melody", "drums", "bass"],
    bassEntryRatio: 0.6,
    surpriseTypes: ["bass-withheld", "texture-bridge"],
    transitionWords: ["wash", "bass hint", "filter", "texture swap"],
    genreWeights: { "5am33r": 5, "ambient-house": 2, "ambient-ukg": 2 },
  },
  {
    id: "ambient-drift",
    name: "Ambient Drift",
    description: "Low-density movement with long texture-led sections.",
    energyCurve: "ambient-drift",
    densityCaps: { intro: 2, middle: 3, peak: 4, breakdown: 2, outro: 2 },
    requiredBehaviors: ["texture-bed", "call-response", "transition-helper"],
    preferredRoles: ["texture", "chords", "melody", "fx"],
    bassEntryRatio: 0.5,
    surpriseTypes: ["texture-bridge", "hook-reprise"],
    transitionWords: ["wash", "texture swap", "dub delay", "air"],
    genreWeights: { "ambient-house": 4, "5am33r": 2 },
  },
  {
    id: "club-tool",
    name: "Club Tool",
    description: "Functional DJ-friendly energy with clear groove sections.",
    energyCurve: "slow-build",
    densityCaps: { intro: 3, middle: 4, peak: 5, breakdown: 2, outro: 3 },
    requiredBehaviors: ["anchor", "fills-only", "transition-helper"],
    preferredRoles: ["drums", "bass", "fx", "chords"],
    bassEntryRatio: 0.25,
    surpriseTypes: ["sudden-mute", "hook-reprise"],
    transitionWords: ["filter", "drum fill", "mute", "DJ exit"],
    genreWeights: { "deep-house": 3, "breakbeat": 2, "ambient-ukg": 2 },
  },
  {
    id: "breakdown-heavy",
    name: "Breakdown Heavy",
    description: "Several breathers and resets before the main return.",
    energyCurve: "wave",
    densityCaps: { intro: 2, middle: 4, peak: 5, breakdown: 2, outro: 2 },
    requiredBehaviors: ["texture-bed", "transition-helper", "drop-impact"],
    preferredRoles: ["texture", "chords", "fx", "drums", "bass"],
    bassEntryRatio: 0.4,
    surpriseTypes: ["texture-bridge", "false-drop", "sudden-mute"],
    transitionWords: ["wash", "mute", "riser", "breakdown cue"],
    genreWeights: { "ambient-ukg": 2, "ambient-house": 2, "breakbeat": 2 },
  },
];

function weightedPick<T>(
  items: readonly T[],
  weightFor: (item: T) => number,
  rng: SeededRandom,
): T {
  const weighted = items.map((item) => ({ item, weight: Math.max(0, weightFor(item)) }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0) return rng.pick(items);

  let cursor = rng.float() * total;
  for (const entry of weighted) {
    cursor -= entry.weight;
    if (cursor <= 0) return entry.item;
  }
  return weighted[weighted.length - 1]?.item ?? rng.pick(items);
}

export function chooseArrangementRecipe(
  template: GenreTemplate,
  rng: SeededRandom,
  randomnessFactor: number,
): ArrangementRecipe {
  if (randomnessFactor === 0) {
    return ARRANGEMENT_RECIPES.find((recipe) => recipe.id === "slow-burn") as ArrangementRecipe;
  }

  return weightedPick(
    ARRANGEMENT_RECIPES,
    (recipe) => recipe.genreWeights?.[template.id] ?? 1,
    rng,
  );
}

function behaviorForTrack(
  track: TrackTemplate,
  recipe: ArrangementRecipe,
  rng: SeededRandom,
): TrackBehavior {
  if (track.role === "timer" || track.role === "guide") return "transition-helper";
  if (track.role === "texture") return "texture-bed";
  if (track.role === "fx") return rng.pick(["transition-helper", "fills-only"]);
  if (track.role === "bass") return recipe.bassEntryRatio >= 0.4 ? "late-entry" : "drop-impact";
  if (track.role === "melody" || track.role === "vocal") return "call-response";
  if (track.role === "drums") return rng.pick(["anchor", "fills-only", "drop-impact"]);
  return rng.pick(["anchor", "texture-bed", "call-response"]);
}

function requiredRolesForTemplate(template: GenreTemplate): Set<TrackRole> {
  const roles = new Set<TrackRole>();
  for (const section of template.sections) {
    for (const role of section.requiredElements) {
      roles.add(role);
    }
  }
  return roles;
}

export function selectTrackRoster(
  template: GenreTemplate,
  recipe: ArrangementRecipe,
  rng: SeededRandom,
  randomnessFactor: number,
): PlannedTrack[] {
  const requiredRoles = requiredRolesForTemplate(template);
  const musicalTracks = template.tracks.filter(
    (track) => track.role !== "timer" && track.role !== "guide",
  );
  const infrastructureTracks = template.tracks.filter(
    (track) => track.role === "timer" || track.role === "guide",
  );

  const selected = new Set<TrackTemplate>();
  for (const role of requiredRoles) {
    const candidates = musicalTracks.filter((track) => track.role === role);
    if (candidates.length > 0) selected.add(rng.pick(candidates));
  }

  for (const track of musicalTracks) {
    if (selected.has(track)) continue;
    const preferred = recipe.preferredRoles.includes(track.role);
    const baseChance = track.optional ? 0.25 : 0.45;
    const chance = Math.min(0.95, baseChance + randomnessFactor * (preferred ? 0.45 : 0.25));
    if (preferred || rng.chance(chance)) {
      if (preferred && randomnessFactor === 0 && track.optional) continue;
      if (rng.chance(chance)) selected.add(track);
    }
  }

  return [...selected, ...infrastructureTracks].map((track) => ({
    ...track,
    behavior: behaviorForTrack(track, recipe, rng),
  }));
}

export function classifyRecipePhase(
  section: SectionRule,
  index: number,
  totalSections: number,
): RecipePhase {
  if (section.position === "intro" || index === 0) return "intro";
  if (section.position === "outro" || index === totalSections - 1) return "outro";

  const name = section.name.toLowerCase();
  if (name.includes("break") || name.includes("dissolve") || name.includes("fountain")) {
    return "breakdown";
  }
  if (
    name.includes("return") ||
    name.includes("drop") ||
    name.includes("full") ||
    name.includes("lift") ||
    name.includes("peak")
  ) {
    return "peak";
  }
  return "middle";
}
