// generateSet(): seed in, a whole 5am33r track plan out. Pure and
// deterministic: the same seed (and Live scale) always gives the same track.

import {
  BEATS_PER_BAR,
  LANE_AUTOMATION,
  LANE_AUTOMATION_2,
  LANE_MIX,
  LANE_MOVES,
  LANE_SECTIONS,
  type AutomationMove,
  type Band,
  type ClipSpec,
  type CueMarker,
  type GeneratedSection,
  type GeneratedSet,
  type Influence,
  type JamClip,
  type Move,
  type Note,
  type Role,
  type TapelineParams,
  type TrackSpec,
} from "./types.js";
import { SeededRandom } from "./random.js";
import { borrowedChord, chooseProgression, reharmonise, resolveKey } from "./theory.js";
import { INSTRUMENT_POOLS, ROLE_BAND, TRACKS, trackFor } from "./templates.js";
import { profileFor, type Mode } from "./modes.js";
import { chooseLiberties, describeLiberties } from "./liberties.js";
import { GOLDEN, chooseJourney, layoutJourney, type LaidOutSection } from "./arrangementRecipes.js";
import { MUTING_MOVES, mixNote, packLanes, planAutomation, scheduleMoves } from "./moves.js";
import { FX_PAD, PART_GENERATORS, chooseStyle, type BorrowWindow, type PartContext, type Style } from "./parts.js";

const pad2 = (n: number): string => String(n).padStart(2, "0");

const MUSICAL_ROLES: Role[] = ["kick", "drums", "hats", "bass", "acid", "chords", "texture", "motif", "air", "chops"];

/** Removes or trims notes that fall inside [from, to) beats. */
function carve(notes: Note[], from: number, to: number): Note[] {
  const out: Note[] = [];
  for (const n of notes) {
    const end = n.startTime + n.duration;
    if (n.startTime >= from && n.startTime < to) continue;
    if (n.startTime < from && end > from) {
      const duration = from - n.startTime;
      if (duration >= 0.05) out.push({ ...n, duration: Math.round(duration * 1000) / 1000 });
      continue;
    }
    out.push(n);
  }
  return out;
}

/** Applies kick-drops, false drops, strip-downs and silence gaps to a clip. */
function applyMutes(notes: Note[], role: Role, clipStartBar: number, moves: Move[]): Note[] {
  let out = notes;
  for (const m of moves) {
    const muted = MUTING_MOVES[m.kind];
    if (!muted) continue;
    if (muted !== "all" && !muted.includes(role)) continue;
    let from = (m.bar - clipStartBar) * BEATS_PER_BAR;
    const to = (m.bar - clipStartBar + m.bars) * BEATS_PER_BAR;
    if (m.kind === "silence-gap") from = to - 1; // the very last beat
    out = carve(out, from, to);
  }
  return out;
}

// Tiny unrepeatable slop on top of each player's habits, in beats.
const JITTER: Partial<Record<Role, number>> = {
  kick: 0.001, drums: 0.004, hats: 0.005, bass: 0.003, acid: 0.002,
  chords: 0.005, motif: 0.006, air: 0.006, chops: 0.004,
};

function lateness(role: Role, style: Style): number {
  if (role === "drums") return style.feel.clap;
  if (role === "hats") return style.feel.hats;
  if (role === "bass") return style.feel.bass;
  if (role === "chords") return style.feel.keys;
  return 0;
}

function habitFor(role: Role, style: Style): { timing: number[]; velocity: number[] } | null {
  if (role === "kick" || role === "drums" || role === "hats") return style.habits.drums;
  if (role === "chords" || role === "motif" || role === "chops") return style.habits.keys;
  if (role === "bass" || role === "acid") return style.habits.bass;
  return null;
}

/** Deterministic 0..1 hash: same inputs, same answer. */
function hash01(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join("|")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Makes the parts feel played, not generated:
 * - Each player has consistent habits (the same push/drag and accents per
 *   16th, every bar), plus a few milliseconds of slop.
 * - Dynamics follow the phrase: settle after the downbeat, lean into the
 *   last bars, land the next phrase's "one".
 * - Optional notes become written variations: decided per position in the
 *   8-bar phrase, so the same fill comes back in the same spot next phrase,
 *   like a part someone wrote, not a dice roll. Only quiet ghost notes keep
 *   a little live chance.
 */
function humanize(
  notes: Note[],
  role: Role,
  style: Style,
  clipStartBar: number,
  sectionStartBar: number,
  seed: string,
  rng: SeededRandom,
): Note[] {
  const jitter = JITTER[role] ?? 0;
  const late = lateness(role, style);
  const habit = habitFor(role, style);
  const out: Note[] = [];
  for (const n of notes) {
    const absBar = clipStartBar + Math.floor(n.startTime / BEATS_PER_BAR);
    const barInPhrase = (absBar - sectionStartBar) % 8;
    const step = Math.round((n.startTime % BEATS_PER_BAR) / 0.25) % 16;

    let probability = n.probability;
    if (probability !== undefined) {
      const ghost = n.velocity < 60;
      if (!ghost) {
        if (hash01(seed, role, barInPhrase, step, n.pitch) >= probability) continue;
        probability = undefined;
      } else {
        probability = Math.max(probability, 0.8);
      }
    }

    const arc = 0.95 + 0.1 * (barInPhrase / 7) ** 2 + (barInPhrase === 0 && step === 0 ? 0.05 : 0);
    const habitVel = habit ? (habit.velocity[step] ?? 0) : 0;
    const velocity = Math.max(1, Math.min(127, Math.round(n.velocity * arc + habitVel + rng.range(-2, 2))));
    const habitTime = habit ? (habit.timing[step] ?? 0) : 0;
    const startTime = Math.max(0, n.startTime + late + habitTime + (jitter ? rng.range(-jitter, jitter) : 0));

    const { probability: _drop, ...rest } = n;
    out.push({
      ...rest,
      startTime: Math.round(startTime * 1000) / 1000,
      velocity,
      ...(probability !== undefined ? { probability } : {}),
    });
  }
  return out;
}

function clampToClip(notes: Note[], lengthBars: number): Note[] {
  const end = lengthBars * BEATS_PER_BAR;
  return notes
    .filter((n) => n.startTime >= 0 && n.startTime < end)
    .map((n) => (n.startTime + n.duration > end ? { ...n, duration: Math.max(0.05, end - n.startTime) } : n))
    .sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch);
}

/** Frequency bands a section's notes cover (drums by role, tonal parts by pitch). */
export function bandsCovered(clips: ClipSpec[], tracks: TrackSpec[], section: GeneratedSection): Set<Band> {
  const roleOf = new Map(tracks.map((t) => [t.name, t.role]));
  const bands = new Set<Band>();
  for (const c of clips) {
    if (c.startBar !== section.startBar || c.notes.length === 0) continue;
    const role = roleOf.get(c.trackName);
    if (!role || role === "guide" || role === "fx") continue;
    if (role === "kick" || role === "drums" || role === "hats" || role === "chops") {
      bands.add(ROLE_BAND[role]);
      continue;
    }
    for (const n of c.notes) bands.add(n.pitch < 48 ? "low" : n.pitch < 72 ? "mid" : "high");
  }
  return bands;
}

function shortTrack(name: string): string {
  return name.includes("·") ? (name.split("·")[1] as string).trim() : name;
}

function durationLabel(bars: number, bpm: number): string {
  const seconds = Math.round((bars * BEATS_PER_BAR * 60) / bpm);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function generateSet(params: TapelineParams): GeneratedSet {
  const seed = params.seed.trim() || "5am33r";
  const rng = new SeededRandom(seed);
  const mode: Mode = params.mode ?? (rng.fork("mode").chance(0.5) ? "calm" : "banger");
  const profile = profileFor(mode);

  const key = resolveKey(rng.fork("key"), params.liveScale, params.key);
  const harmonyRng = rng.fork("harmony");
  const progression = chooseProgression(key, harmonyRng);
  const reharm = reharmonise(key, progression);
  const liberties = chooseLiberties(rng.fork("liberties"), profile);
  const bpmChoices = Object.keys(profile.bpmWeights).map(Number);
  const randomBpm = rng.fork("bpm").weighted(bpmChoices, (b) => profile.bpmWeights[b] ?? 1);
  const bpm = params.bpm !== undefined && Number.isFinite(params.bpm)
    ? Math.round(Math.max(60, Math.min(200, params.bpm)) * 10) / 10
    : randomBpm;
  const journey = chooseJourney(rng.fork("journey"), profile);
  const laid: LaidOutSection[] = layoutJourney(journey, rng.fork("layout"), {
    climaxAt: liberties.climaxAt,
    intro: liberties.intro,
    outro: liberties.outro,
  });

  // --- The band: what this track is made of. Nothing is guaranteed. --------
  const bandRng = rng.fork("band");
  const band = new Set<Role>();
  for (const [role, odds] of Object.entries(profile.bandOdds)) {
    if (bandRng.chance(odds as number)) band.add(role as Role);
  }
  // Not a rule, just not an empty track: at least three things playing.
  for (const fallback of ["kick", "motif", "texture", "bass", "chords"] as Role[]) {
    if ([...band].filter((r) => MUSICAL_ROLES.includes(r)).length >= 3) break;
    band.add(fallback);
  }
  for (const s of laid) {
    const phase = s.blueprint.phase;
    if (!liberties.kickInBuilds && phase === "build") s.roles = s.roles.filter((r) => r !== "kick");
    if (!s.roles.includes("bass")) {
      if (liberties.bassEntry === "start" && (phase !== "breakdown" || bandRng.chance(0.4))) s.roles.push("bass");
      if (liberties.bassEntry === "early" && phase === "build") {
        s.roles.push("bass");
        s.enters = { ...(s.enters ?? {}), bass: 0.5 };
      }
    }
    // Bangers keep the vocal chops going through every groove and peak.
    if (mode === "banger" && (phase === "groove" || phase === "peak") && !s.roles.includes("chops")) s.roles.push("chops");
    s.roles = s.roles.filter((r) => band.has(r));
    if (liberties.fillSpectrum && band.has("texture")) {
      const r = new Set(s.roles);
      const noHighs = !r.has("hats") && !r.has("air");
      const noMids = !r.has("chords") && !r.has("acid") && !r.has("drums");
      if (!r.has("texture") && (noHighs || noMids)) s.roles.push("texture");
    }
  }

  const moves = scheduleMoves(laid, journey, rng.fork("moves"), liberties);
  const automation: AutomationMove[] = planAutomation(laid, moves, rng.fork("automation"), band);
  const style: Style = chooseStyle(rng.fork("style"), liberties.peakFourFloor, profile);
  const partsRng = rng.fork("parts");
  const humanRng = rng.fork("humanize");

  // Only the band gets tracks. Instruments rotate, sends vary a little.
  const instrumentRng = rng.fork("instruments");
  let tracks: TrackSpec[] = TRACKS.filter((t) => t.role === "guide" || band.has(t.role)).map((t) => {
    // A sub needs a clean sine (Operator's default); a mid bassline wants grit.
    const pool = t.role === "bass"
      ? (style.bassRegister === "sub" ? ["Operator"] : ["Drift", "Analog", "Wavetable"])
      : INSTRUMENT_POOLS[t.role];
    const devices = pool && t.devices.length > 0 ? [instrumentRng.pick(pool), ...t.devices.slice(1)] : t.devices;
    const nudge = (v: number): number => Math.round(Math.max(0, Math.min(1, v + instrumentRng.range(-0.05, 0.05))) * 100) / 100;
    return { ...t, devices, ...(t.sends ? { sends: [nudge(t.sends[0]), nudge(t.sends[1])] as [number, number] } : {}) };
  });

  // Borrowed chords (0-2): 4 bars each. Their favourite spot is the end of
  // "Held Breath", but they can land in any section.
  const borrowRng = rng.fork("borrow");
  const borrowWindows = new Map<number, BorrowWindow & { label: string; bar: number }>();
  const borrowCandidates = laid
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.lengthBars >= 8 && s.blueprint.phase !== "intro");
  const held = borrowCandidates.filter(({ s }) => s.blueprint.id === "held-breath");
  const others = borrowRng.shuffle(borrowCandidates.filter(({ s }) => s.blueprint.id !== "held-breath"));
  const borrowOrder = borrowRng.chance(0.7) ? [...held, ...others] : borrowRng.shuffle([...held, ...others]);
  for (const { s, i } of borrowOrder.slice(0, liberties.borrowedChords)) {
    const chord = borrowedChord(key, borrowRng);
    if (!chord) continue;
    const fromBar = s.blueprint.id === "held-breath"
      ? s.lengthBars - 4
      : 4 * borrowRng.nextInt(1, Math.floor(s.lengthBars / 4) - 1);
    borrowWindows.set(i, {
      fromBar,
      toBar: fromBar + 4,
      pcs: chord.pcs,
      rootPc: chord.rootPc,
      label: chord.label,
      bar: s.startBar + fromBar,
    });
  }

  const totalBars = laid.reduce((sum, s) => sum + s.lengthBars, 0);
  const sections: GeneratedSection[] = laid.map((s, index) => ({
    index,
    id: s.blueprint.id,
    name: s.name,
    phase: s.blueprint.phase,
    startBar: s.startBar,
    lengthBars: s.lengthBars,
    mood: s.mood,
    intensity: s.blueprint.intensity,
    roles: s.roles,
  }));

  const clips: ClipSpec[] = [];
  const contextFor = (s: LaidOutSection, sectionMoves: Move[], r: SeededRandom, borrow?: BorrowWindow): PartContext => ({
    loopEnding: liberties.loopBackEnding,
    key,
    phase: s.blueprint.phase,
    sectionId: s.blueprint.id,
    startBar: s.startBar,
    lengthBars: s.lengthBars,
    intensity: Math.min(1, s.blueprint.intensity * profile.intensityScale),
    progression: s.blueprint.phase === "breakdown" && liberties.reharmBreakdowns ? reharm : progression,
    mainProgression: progression,
    moves: sectionMoves,
    style,
    rng: r,
    ...(borrow ? { borrow } : {}),
  });

  // --- Music ---------------------------------------------------------------
  laid.forEach((s, index) => {
    const ctx = contextFor(s, moves, partsRng.fork(`section-${index}`), borrowWindows.get(index));
    const label = `${pad2(index + 1)} ${s.name.toUpperCase()}`;
    for (const role of MUSICAL_ROLES) {
      if (!s.roles.includes(role)) continue;
      const gen = PART_GENERATORS[role];
      if (!gen) continue;
      let notes = gen({ ...ctx, rng: ctx.rng.fork(role) });
      const enterBar = Math.round((s.enters?.[role] ?? s.blueprint.enters?.[role] ?? 0) * s.lengthBars);
      if (enterBar > 0) notes = notes.filter((n) => n.startTime >= enterBar * BEATS_PER_BAR);
      const exitFraction = s.blueprint.exits?.[role];
      if (exitFraction !== undefined) {
        const exitBeat = Math.round(exitFraction * s.lengthBars) * BEATS_PER_BAR;
        notes = notes.filter((n) => n.startTime < exitBeat).map((n) =>
          n.startTime + n.duration > exitBeat ? { ...n, duration: exitBeat - n.startTime } : n);
      }
      notes = humanize(notes, role, style, s.startBar, s.startBar, seed, humanRng.fork(`${index}-${role}`));
      notes = clampToClip(applyMutes(notes, role, s.startBar, moves), s.lengthBars);
      if (notes.length === 0) continue;
      const track = trackFor(role);
      clips.push({ trackName: track.name, startBar: s.startBar, lengthBars: s.lengthBars, name: label, color: track.color, notes });
    }
  });

  // --- FX events: risers, impacts, swells, tape stops -----------------------
  const fxTrack = trackFor("fx");
  let fxFreeAt = 0;
  for (const m of band.has("fx") ? moves : []) {
    const pitch = FX_PAD[m.kind];
    if (pitch === undefined || m.bar < fxFreeAt) continue;
    const lengthBars = Math.max(1, m.bars);
    clips.push({
      trackName: fxTrack.name,
      startBar: m.bar,
      lengthBars,
      name: m.label.toUpperCase(),
      color: fxTrack.color,
      // Risers stop one beat early so the silence gap before the drop stays silent.
      notes: [{ pitch, startTime: 0, duration: lengthBars * BEATS_PER_BAR - (m.kind === "riser" ? 1 : 0.05), velocity: 110 }],
    });
    fxFreeAt = m.bar + lengthBars;
  }

  // --- Guide lanes ----------------------------------------------------------
  const guideColor = (lane: string): number => (tracks.find((t) => t.name === lane) as TrackSpec).color;

  sections.forEach((s, i) => {
    const start = i === 0 ? "START HERE -> read the 5 top lanes · " : "";
    const star = s.id === "moment" ? " ★" : "";
    clips.push({
      trackName: LANE_SECTIONS,
      startBar: s.startBar,
      lengthBars: s.lengthBars,
      name: `${start}${pad2(i + 1)} ${s.name.toUpperCase()}${star} · ${s.mood} · ${s.lengthBars} bars`,
      color: guideColor(LANE_SECTIONS),
      notes: [],
    });
    clips.push({
      trackName: LANE_MIX,
      startBar: s.startBar,
      lengthBars: s.lengthBars,
      name: mixNote(laid[i] as LaidOutSection),
      color: guideColor(LANE_MIX),
      notes: [],
    });
  });

  // MOVES lane: one clip per start bar, running until the next move starts.
  const moveBars = [...new Set(moves.map((m) => m.bar))].sort((a, b) => a - b);
  moveBars.forEach((bar, i) => {
    const here = moves.filter((m) => m.bar === bar);
    const nextBar = moveBars[i + 1] ?? totalBars;
    const lengthBars = Math.max(1, Math.min(nextBar, bar + Math.max(...here.map((m) => m.bars))) - bar);
    clips.push({
      trackName: LANE_MOVES,
      startBar: bar,
      lengthBars,
      name: here.map((m) => `${m.label} (${m.influence})`).join(" + "),
      color: guideColor(LANE_MOVES),
      notes: [],
    });
  });

  const lanes = [LANE_AUTOMATION, LANE_AUTOMATION_2];
  const packed = packLanes(automation, lanes.length);
  for (const { lane, item } of packed) {
    clips.push({
      trackName: lanes[lane] as string,
      startBar: item.startBar,
      lengthBars: item.lengthBars,
      name: `${shortTrack(item.trackName)} › ${item.target}: ${item.shape}`,
      color: guideColor(LANE_AUTOMATION),
      notes: [],
    });
  }
  const placedAutomation = packed.map((p) => p.item);

  // Auto Filter only where an automation note actually needs one.
  tracks = tracks.map((t) =>
    placedAutomation.some((a) => a.trackName === t.name && a.target.includes("Auto Filter"))
      ? { ...t, devices: [...t.devices, "Auto Filter"] }
      : t,
  );

  // --- Locators ---------------------------------------------------------------
  const cueMarkers: CueMarker[] = sections.map((s, i) => ({
    bar: s.startBar,
    name: `${pad2(i + 1)} ${s.name.toUpperCase()}${s.id === "moment" ? " ★" : ""}`,
  }));
  for (const m of moves) {
    if (m.label === "the real drop" && !cueMarkers.some((c) => c.bar === m.bar)) {
      cueMarkers.push({ bar: m.bar, name: "THE REAL DROP" });
    }
  }
  for (const w of borrowWindows.values()) {
    if (!cueMarkers.some((c) => c.bar === w.bar)) cueMarkers.push({ bar: w.bar, name: `BORROWED CHORD: ${w.label}` });
  }
  cueMarkers.sort((a, b) => a.bar - b.bar);

  // --- JAM scene: 16 bars of everything, looping in Session view --------------
  const jamSection: LaidOutSection = {
    blueprint: {
      id: "jam",
      name: "Jam",
      phase: "groove",
      lengths: [16],
      mood: "jam",
      intensity: 0.8,
      roles: MUSICAL_ROLES.filter((r) => band.has(r)),
    },
    name: "Jam",
    mood: "jam",
    startBar: 0,
    lengthBars: 16,
    roles: MUSICAL_ROLES.filter((r) => band.has(r)),
  };
  const jamCtx = contextFor(jamSection, [], partsRng.fork("jam"));
  const jamClips: JamClip[] = [];
  for (const role of MUSICAL_ROLES.filter((r) => band.has(r))) {
    const gen = PART_GENERATORS[role];
    if (!gen) continue;
    const raw = gen({ ...jamCtx, rng: jamCtx.rng.fork(role) });
    const notes = clampToClip(humanize(raw, role, style, 0, 0, seed, humanRng.fork(`jam-${role}`)), 16);
    const track = trackFor(role);
    jamClips.push({ trackName: track.name, lengthBars: 16, name: "JAM · 16 bar loop", color: track.color, notes });
  }

  // --- Summary ------------------------------------------------------------
  const moment = sections.find((s) => s.id === "moment") as GeneratedSection;
  const influenceCounts = new Map<Influence, number>();
  for (const m of moves) influenceCounts.set(m.influence, (influenceCounts.get(m.influence) ?? 0) + 1);

  return {
    seed,
    mode,
    bpm,
    key,
    journeyId: journey.id,
    totalBars,
    tracks,
    sections,
    clips,
    moves,
    automation: placedAutomation,
    cueMarkers,
    jam: { sceneName: `JAM · ${key.label} · ${bpm} BPM`, clips: jamClips },
    progression,
    band: [...band],
    liberties,
    styleLabel: [
      `${style.kickName} kick`,
      `${style.bass} ${style.bassRegister === "mid" ? "mid-range bassline" : "sub bass"}`,
      `${style.chords} keys in ${style.voicing} voicings`,
      `${style.acid.length}-step acid`,
      `${style.percCycle.length}-step perc`,
      ...(band.has("chops") ? [style.chopStyle === "pad" ? "vocal pads" : "rhythmic vocal chops"] : []),
    ].join(" · "),
    palette: tracks
      .filter((t) => INSTRUMENT_POOLS[t.role] && t.devices[0])
      .map((t) => `${shortTrack(t.name)}: ${t.devices[0]}`)
      .join(" · "),
    summary: {
      seed,
      modeName: profile.name,
      journeyName: journey.name,
      journeyDescription: journey.description,
      bpm,
      keyLabel: key.label,
      keyFromLive: key.fromLive,
      totalBars,
      durationLabel: durationLabel(totalBars, bpm),
      momentBar: moment.startBar,
      momentRatio: Math.round((moment.startBar / totalBars) * 1000) / 1000,
      borrowedChords: [...borrowWindows.values()].map((w) => ({ label: w.label, bar: w.bar })).sort((a, b) => a.bar - b.bar),
      libertiesTaken: describeLiberties(liberties),
      movesCount: moves.length,
      automationCount: placedAutomation.length,
      influences: [...influenceCounts.entries()]
        .map(([influence, count]) => ({ influence, moves: count }))
        .sort((a, b) => b.moves - a.moves),
      todos: tracks.filter((t) => t.todo).map((t) => ({ track: t.name, todo: t.todo as string })),
      sections: sections.map((s) => ({ name: s.name, startBar: s.startBar, lengthBars: s.lengthBars, mood: s.mood })),
    },
  };
}

export { GOLDEN };
