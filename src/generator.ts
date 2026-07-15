import {
  type GenreTemplate,
  type SectionRule,
  type TrackRole,
  type TapelineParams,
  type GeneratedSet,
  type GeneratedTrack,
  type GeneratedSection,
  type GeneratedClip,
  type TimerEvent,
  type CueMarker,
  type GeneratedSurpriseEvent,
  type SummaryReport,
  TRANSITION_TIMER_TRACK,
  SCENE_NOTES_TRACK,
  BEATS_PER_BAR,
} from "./types.js";
import { getTemplate } from "./templates.js";
import { SeededRandom } from "./random.js";
import {
  chooseArrangementRecipe,
  classifyRecipePhase,
  selectTrackRoster,
} from "./arrangementRecipes.js";

// Words the "prepare transition" instruction can resolve to. Varied by the RNG.
const TRANSITION_WORDS = ["filter", "wash", "mute", "riser", "texture swap"];
const RANDOM_DURATION_MIN_TENTHS = 601; // 60.1 seconds
const RANDOM_DURATION_MAX_TENTHS = 2999; // 299.9 seconds

// Live clip colors as packed RGB integers (0xRRGGBB). The exact integer
// encoding Live expects is verified separately (see notes.md / adapter); the
// adapter is responsible for any re-encoding. Keep one color per role so a live
// performer can read the arrangement at a glance.
const ROLE_COLOR: Record<TrackRole, number> = {
  texture: 0x6fa8dc, // sky blue
  drums: 0xe06666, // warm red
  bass: 0x8e7cc3, // violet
  chords: 0xf6b26b, // amber
  melody: 0xffd966, // yellow
  vocal: 0x93c47d, // green
  fx: 0x76a5af, // teal
  guide: 0xb7b7b7, // grey
  timer: 0xff3b30, // alert red
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Snaps `section`'s bar bounds to whole multiples of the chosen phrase length. */
function normalizeBounds(
  section: SectionRule,
  phrase: number,
): { min: number; max: number } {
  const min = Math.max(phrase, Math.ceil(section.minBars / phrase) * phrase);
  const max = Math.max(min, Math.floor(section.maxBars / phrase) * phrase);
  return { min, max };
}

/** Discrete phrase-aligned length options between min and max (inclusive). */
function lengthOptions(min: number, max: number, phrase: number): number[] {
  const opts: number[] = [];
  for (let l = min; l <= max; l += phrase) {
    opts.push(l);
  }
  return opts.length > 0 ? opts : [min];
}

function randomDurationSeconds(rng: SeededRandom): number {
  let tenths = rng.nextInt(RANDOM_DURATION_MIN_TENTHS, RANDOM_DURATION_MAX_TENTHS);
  if (tenths % 10 === 0) tenths += 1;
  return tenths / 10;
}

/** Resolve the effective seed: explicit seed, else derived from all params. */
function resolveSeed(params: TapelineParams): string {
  if (params.seed && params.seed.trim().length > 0) {
    return params.seed.trim();
  }
  return [
    params.genreId,
    params.durationSeconds ?? "random-duration",
    params.bpm,
    params.phraseLengthBars,
    params.energyCurve,
    params.randomness,
  ].join("|");
}

/**
 * Orders the template's sections: intro pinned first, outro pinned last, and
 * "compatible" middle sections (those with the same number of required
 * elements) optionally reordered by the seeded RNG. Sections are kept in
 * ascending complexity so the energy arc (build -> peak -> resolve) survives.
 */
function orderSections(
  template: GenreTemplate,
  rng: SeededRandom,
  randomnessFactor: number,
): SectionRule[] {
  const intro = template.sections.filter((s) => s.position === "intro");
  const outro = template.sections.filter((s) => s.position === "outro");
  const middle = template.sections.filter(
    (s) => s.position !== "intro" && s.position !== "outro",
  );

  if (randomnessFactor === 0) {
    return [...intro, ...middle, ...outro];
  }

  // Group middles by required-element count (a complexity proxy) and shuffle
  // within each group when randomness calls for it. Groups stay in ascending
  // order so we never, e.g., place the full-groove return before the build.
  const groups = new Map<number, SectionRule[]>();
  for (const s of middle) {
    const key = s.requiredElements.length;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }
  const orderedMiddle: SectionRule[] = [];
  for (const key of [...groups.keys()].sort((a, b) => a - b)) {
    const list = groups.get(key) as SectionRule[];
    orderedMiddle.push(...(rng.chance(randomnessFactor) ? rng.shuffle(list) : list));
  }
  return [...intro, ...orderedMiddle, ...outro];
}

/**
 * Computes a length (in bars) for each ordered section so that the total
 * matches the target duration exactly while every section remains a whole
 * multiple of the phrase length. Returns the (possibly extended) section list
 * paired with its length; reprises of middle sections are appended when a long
 * duration cannot be filled by growing existing sections.
 */
function layoutSections(
  ordered: SectionRule[],
  phrase: number,
  targetBars: number,
  rng: SeededRandom,
  randomnessFactor: number,
): { rule: SectionRule; length: number; isReprise: boolean }[] {
  const bounds = ordered.map((s) => normalizeBounds(s, phrase));
  const isMiddle = ordered.map(
    (s) => s.position !== "intro" && s.position !== "outro",
  );

  // Working copy we can trim down for short durations.
  const layout = ordered.map((rule, i) => {
    const { min, max } = bounds[i] as { min: number; max: number };
    const opts = lengthOptions(min, max, phrase);
    const length =
      randomnessFactor > 0 && rng.chance(randomnessFactor)
        ? rng.pick(opts)
        : min;
    return { rule, length, min, max, middle: isMiddle[i] as boolean, isReprise: false };
  });

  const total = () => layout.reduce((sum, s) => sum + s.length, 0);

  // Too long for the target: first pull every section back to its minimum.
  if (total() > targetBars) {
    for (const s of layout) {
      s.length = s.min;
    }
  }
  // Still too long: drop trailing middle sections (keep intro, outro, >=1 middle).
  while (total() > targetBars) {
    const middleCount = layout.filter((s) => s.middle).length;
    if (middleCount <= 1) break;
    // Remove the last middle section (the one just before the outro).
    let removeAt = -1;
    for (let i = layout.length - 1; i >= 0; i--) {
      if (layout[i]?.middle) {
        removeAt = i;
        break;
      }
    }
    if (removeAt < 0) break;
    layout.splice(removeAt, 1);
  }

  // Too short: grow growable sections one phrase at a time, preferring middles.
  let guard = 0;
  while (total() < targetBars && guard++ < 100000) {
    const growable = layout.filter((s) => s.length < s.max);
    const growableMiddle = growable.filter((s) => s.middle);
    const pool = growableMiddle.length > 0 ? growableMiddle : growable;
    if (pool.length === 0) break;
    const choice =
      randomnessFactor > 0 ? rng.pick(pool) : (pool[0] as (typeof pool)[number]);
    choice.length += phrase;
  }

  // Everything maxed out and still short: append reprises of middle sections.
  if (total() < targetBars) {
    const middles = ordered.filter(
      (s) => s.position !== "intro" && s.position !== "outro",
    );
    const outroAt = layout.findIndex((s) => s.rule.position === "outro");
    let cursor = 0;
    guard = 0;
    while (total() < targetBars && middles.length > 0 && guard++ < 100000) {
      const base =
        randomnessFactor > 0 ? rng.pick(middles) : (middles[cursor % middles.length] as SectionRule);
      cursor++;
      const { min, max } = normalizeBounds(base, phrase);
      const remaining = targetBars - total();
      const length = Math.max(phrase, Math.min(max, remaining));
      const reprise = { rule: base, length, min, max, middle: true, isReprise: true };
      if (outroAt >= 0) {
        layout.splice(layout.length - 1, 0, reprise); // before the outro
      } else {
        layout.push(reprise);
      }
    }
  }

  return layout.map((s) => ({ rule: s.rule, length: s.length, isReprise: s.isReprise }));
}

export function generateSet(params: TapelineParams): GeneratedSet {
  const template = getTemplate(params.genreId);
  const seed = resolveSeed(params);
  const rng = new SeededRandom(seed);

  const phrase = params.phraseLengthBars;
  const randomnessFactor = clamp(params.randomness, 0, 100) / 100;
  const recipe = chooseArrangementRecipe(template, rng, randomnessFactor);
  const roster = selectTrackRoster(template, recipe, rng, randomnessFactor);
  const musicalRoster = roster.filter(
    (track) => track.role !== "timer" && track.role !== "guide",
  );
  const behaviorByTrack = new Map(roster.map((track) => [track.name, track.behavior]));
  const selectedRoles = new Set(musicalRoster.map((track) => track.role));

  // BPM is clamped into the genre range and never randomized outside it.
  const [bpmMin, bpmMax] = template.bpmRange;
  const bpm = clamp(Math.round(params.bpm), bpmMin, bpmMax);

  const durationSeconds = params.durationSeconds ?? randomDurationSeconds(rng);

  // Target total bars from duration in seconds (4/4 assumed). Floor so the
  // arrangement never rounds up beyond the chosen/generated time.
  const rawBars = (durationSeconds * bpm) / (60 * BEATS_PER_BAR);
  const targetBars = Math.max(phrase, Math.floor(rawBars / phrase) * phrase);

  const ordered = orderSections(template, rng, randomnessFactor);
  const laidOut = layoutSections(ordered, phrase, targetBars, rng, randomnessFactor);

  // --- Tracks (skip the dedicated guide lanes here; they are well-known) -----
  const tracks: GeneratedTrack[] = roster.map((t) => ({
    name: t.name,
    role: t.role,
    behavior: t.behavior,
  }));

  // Density probabilities. With randomness 0 we emit only the minimal skeleton
  // (one clip per required role); higher randomness layers more in.
  const extraRequiredProb = randomnessFactor > 0 ? clamp(0.4 + 0.4 * randomnessFactor, 0, 1) : 0;
  const allowedExtraProb = randomnessFactor > 0 ? clamp(0.25 + 0.5 * randomnessFactor, 0, 1) : 0;

  const sections: GeneratedSection[] = [];
  const clips: GeneratedClip[] = [];
  const timerEvents: TimerEvent[] = [];
  const cueMarkers: CueMarker[] = [];
  const surpriseEvents: GeneratedSurpriseEvent[] = [];
  // Live keys cue points by time; never create two at the same bar.
  const usedCueBars = new Set<number>();
  const usedSurpriseTypes = new Set<string>();
  const addCueMarker = (bar: number, name: string): void => {
    if (usedCueBars.has(bar)) return;
    usedCueBars.add(bar);
    cueMarkers.push({ bar, name });
  };

  // Track-name occurrence counts so reprises don't collide visually.
  let startBar = 0;
  laidOut.forEach((item, idx) => {
    const sectionIndex = idx;
    const number = idx + 1;
    const len = item.length;
    const phase = classifyRecipePhase(item.rule, idx, laidOut.length);
    const densityCap = recipe.densityCaps[phase];
    const baseName = item.isReprise ? `${item.rule.name} (reprise)` : item.rule.name;
    const clipBaseName = `${pad2(number)} ${baseName.toUpperCase()} - ${len} bars`;

    // Allowed/required roles for this section, with the union enforced so
    // required roles are always considered allowed.
    const allowed = new Set<TrackRole>([
      ...item.rule.requiredElements,
      ...item.rule.allowedElements,
    ]);
    const required = new Set<TrackRole>(item.rule.requiredElements);

    for (const role of [...allowed]) {
      if (!selectedRoles.has(role)) allowed.delete(role);
    }
    for (const role of [...required]) {
      if (!selectedRoles.has(role)) required.delete(role);
    }

    // 5am33r safety rule: bass must never appear in the opening section.
    if (template.id === "5am33r" && sectionIndex === 0) {
      allowed.delete("bass");
      required.delete("bass");
    }

    const sectionStartRatio = targetBars > 0 ? startBar / targetBars : 0;
    if (sectionStartRatio < recipe.bassEntryRatio) {
      allowed.delete("bass");
      required.delete("bass");
    }

    // Section-boundary locator first, so it owns this bar if a timer event
    // happens to coincide with the section start.
    addCueMarker(startBar, `${pad2(number)} ${baseName.toUpperCase()}`);

    const addSurprise = (
      type: (typeof recipe.surpriseTypes)[number],
      name: string,
      offsetBars: number,
    ): void => {
      if (usedSurpriseTypes.has(type)) return;
      if (randomnessFactor === 0 || !recipe.surpriseTypes.includes(type)) return;
      const bar = startBar + clamp(offsetBars, 0, Math.max(0, len - 1));
      const label = `SURPRISE: ${name}`;
      surpriseEvents.push({ type, name, bar, sectionIndex });
      timerEvents.push({
        trackName: TRANSITION_TIMER_TRACK,
        bar,
        instruction: label,
        sectionIndex,
      });
      addCueMarker(bar, label);
      usedSurpriseTypes.add(type);
    };

    if (phase === "breakdown" && rng.chance(0.25 + randomnessFactor * 0.5)) {
      addSurprise("texture-bridge", "texture-only bridge", 0);
    }
    if (phase === "breakdown" && rng.chance(0.2 + randomnessFactor * 0.45)) {
      addSurprise("false-drop", "false drop into stripped section", 0);
    }
    if ((phase === "middle" || phase === "peak") && rng.chance(0.15 + randomnessFactor * 0.35)) {
      addSurprise("sudden-mute", "one-bar sudden mute", Math.max(0, len - 2));
    }
    if (phase === "peak" && rng.chance(0.25 + randomnessFactor * 0.45)) {
      addSurprise("hook-reprise", "hook reprise", 0);
    }
    if (
      recipe.surpriseTypes.includes("bass-withheld") &&
      !usedSurpriseTypes.has("bass-withheld") &&
      sectionStartRatio < recipe.bassEntryRatio
    ) {
      addSurprise("bass-withheld", "bass withheld for later arrival", 0);
    }

    const satisfied = new Set<TrackRole>();
    const activeRoles = new Set<TrackRole>();

    for (const track of musicalRoster) {
      if (track.role === "timer" || track.role === "guide") continue;
      if (!allowed.has(track.role)) continue;

      const isPrimaryRequired = required.has(track.role) && !satisfied.has(track.role);
      let include = false;
      if (isPrimaryRequired) {
        include = true;
        satisfied.add(track.role);
      } else if (randomnessFactor > 0) {
        const prob = required.has(track.role) ? extraRequiredProb : allowedExtraProb;
        // Optional tracks are a touch less likely than non-optional ones.
        const behavior = behaviorByTrack.get(track.name);
        const behaviorBoost =
          behavior === "anchor" || behavior === "texture-bed" || behavior === "drop-impact"
            ? 0.12
            : 0;
        include = rng.chance(track.optional ? prob * 0.8 + behaviorBoost : prob + behaviorBoost);
      }

      if (include && (isPrimaryRequired || activeRoles.size < densityCap)) {
        activeRoles.add(track.role);
        clips.push({
          trackName: track.name,
          startBar,
          lengthBars: len,
          name: clipBaseName,
          color: ROLE_COLOR[track.role],
        });
      }
    }

    // SCENE NOTES guide clip: one per section, spanning the whole section.
    const moodSuffix = item.rule.mood ? ` | ${item.rule.mood}` : "";
    clips.push({
      trackName: SCENE_NOTES_TRACK,
      startBar,
      lengthBars: len,
      name: `${clipBaseName}${moodSuffix}`,
      color: ROLE_COLOR.guide,
    });

    // TRANSITION TIMER events. Transition safety logic is never randomized;
    // only the wording of the "prepare" event is. Events that would fall
    // outside the section are dropped, so they never exceed the section length.
    for (const rule of template.transitionRules) {
      const within = len - rule.offsetFromEndBars; // 0-based bar inside section
      if (within < 0 || within >= len) continue;

      let instruction = rule.instruction;
      if (rule.instruction === "prepare transition") {
        const words = recipe.transitionWords.length > 0 ? recipe.transitionWords : TRANSITION_WORDS;
        const word =
          randomnessFactor > 0 ? rng.pick(words) : (words[0] as string);
        instruction = `prepare transition (${word})`;
      }

      const absoluteBar = startBar + within;
      const barLabel = within + 1; // 1-based, as in "BAR 09"
      const text = `BAR ${pad2(barLabel)}: ${instruction}`;

      timerEvents.push({
        trackName: TRANSITION_TIMER_TRACK,
        bar: absoluteBar,
        instruction: text,
        sectionIndex,
      });
      addCueMarker(absoluteBar, text);
    }

    sections.push({
      index: sectionIndex,
      name: baseName,
      startBar,
      lengthBars: len,
      ...(item.rule.mood ? { mood: item.rule.mood } : {}),
      activeRoles: [...activeRoles],
      recipePhase: phase,
    });

    startBar += len;
  });

  const totalBars = startBar;

  const summary: SummaryReport = {
    genreName: template.name,
    recipeName: recipe.name,
    bpm,
    phraseLengthBars: phrase,
    totalBars,
    durationSeconds,
    activeTrackRoster: tracks.map((track) => track.name),
    surpriseEvents: surpriseEvents.map((event) => `${event.name} @ bar ${event.bar + 1}`),
    energyCurve: params.energyCurve,
    randomness: params.randomness,
    seed,
    trackCount: tracks.length,
    sectionCount: sections.length,
    clipCount: clips.length,
    timerEventCount: timerEvents.length,
    cueMarkerCount: cueMarkers.length,
    sections: sections.map((s) => ({
      name: s.name,
      startBar: s.startBar,
      lengthBars: s.lengthBars,
    })),
  };

  return {
    genreId: template.id,
    bpm,
    phraseLengthBars: phrase,
    totalBars,
    tracks,
    sections,
    clips,
    timerEvents,
    cueMarkers,
    surpriseEvents,
    summary,
  };
}
