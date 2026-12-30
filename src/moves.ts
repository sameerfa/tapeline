// Moves: the cure for "minimal, nothing happens", without sounding like a
// machine ticking boxes. Something changes every 4, 8 or 16 bars (chosen per
// run), a new groove gets its first slot to sit, changes lean toward the end
// of a phrase (where a human builds tension), and hotter sections stack more.
// Most moves change the notes, not just a label.

import {
  type AutomationMove,
  type Influence,
  type Move,
  type MoveKind,
  type Phase,
  type Role,
} from "./types.js";
import { SeededRandom } from "./random.js";
import { trackFor } from "./templates.js";
import { type LaidOutSection, type Journey } from "./arrangementRecipes.js";
import { type Liberties } from "./liberties.js";

type MoveDef = {
  kind: MoveKind;
  label: string;
  influence: Influence;
  phases: Phase[];
  needs: Role[];
  bars: number;
  /** "end": last bars of the slot; "start": first bar; "any": anywhere it fits (off the grid on purpose). */
  at: "start" | "end" | "any";
  weight: number;
};

const ALL: Phase[] = ["intro", "build", "groove", "breakdown", "peak", "outro"];

export const MOVE_DEFS: MoveDef[] = [
  { kind: "kick-drop", label: "kick out for a bar", influence: "Paul Kalkbrenner", phases: ["groove", "peak"], needs: ["kick"], bars: 1, at: "end", weight: 2 },
  { kind: "ratchet-fill", label: "ratchet snare fill, 32nds", influence: "Aphex Twin", phases: ["build", "groove", "peak"], needs: ["drums"], bars: 1, at: "end", weight: 3 },
  { kind: "halftime", label: "half-time for 2 bars", influence: "Skrillex", phases: ["groove", "peak"], needs: ["drums"], bars: 2, at: "end", weight: 2 },
  { kind: "hats-open", label: "open hats join", influence: "Paul Kalkbrenner", phases: ["build", "groove"], needs: ["hats"], bars: 4, at: "start", weight: 2 },
  { kind: "perc-3-over-4", label: "hats go 3-over-4", influence: "Four Tet", phases: ["build", "groove", "peak"], needs: ["hats"], bars: 4, at: "start", weight: 3 },
  { kind: "chord-stabs", label: "keys chop into stabs", influence: "Fred again..", phases: ["build", "groove", "peak"], needs: ["chords"], bars: 2, at: "any", weight: 3 },
  { kind: "motif-octave", label: "hook jumps an octave up", influence: "Paul Kalkbrenner", phases: ["groove", "peak"], needs: ["motif"], bars: 4, at: "start", weight: 2 },
  { kind: "motif-answer", label: "hook answers itself differently", influence: "Four Tet", phases: ["build", "groove", "peak", "breakdown", "outro"], needs: ["motif"], bars: 4, at: "start", weight: 3 },
  { kind: "bass-octave-bounce", label: "bass bounces octaves", influence: "Fred again..", phases: ["groove", "peak"], needs: ["bass"], bars: 4, at: "any", weight: 2 },
  { kind: "acid-mutate", label: "acid line mutates", influence: "Aphex Twin", phases: ["groove", "peak"], needs: ["acid"], bars: 4, at: "any", weight: 3 },
  { kind: "pointillism", label: "scattered high notes, panned wide", influence: "Stockhausen", phases: ["intro", "build", "breakdown", "outro"], needs: ["air"], bars: 4, at: "any", weight: 3 },
  { kind: "strip-to-motif", label: "only hook + sky for 2 bars", influence: "Floating Points", phases: ["groove", "peak"], needs: ["motif", "texture"], bars: 2, at: "end", weight: 1 },
  { kind: "texture-swap", label: "sky texture opens a new voicing", influence: "Floating Points", phases: ["intro", "build", "breakdown", "outro"], needs: ["texture"], bars: 4, at: "start", weight: 3 },
  { kind: "chop-stutter", label: "vocal chop stutters into the next bar", influence: "Fred again..", phases: ["build", "groove", "peak"], needs: ["chops"], bars: 1, at: "end", weight: 3 },
  { kind: "vocal-chop", label: "stutter-chop the voice memo, 1/16", influence: "Fred again..", phases: ["build", "groove", "peak", "breakdown"], needs: ["vocal"], bars: 2, at: "any", weight: 2 },
  { kind: "delay-throw", label: "echo throw on the hook's last note", influence: "Four Tet", phases: ALL, needs: ["motif"], bars: 1, at: "any", weight: 2 },
  { kind: "reverse-swell", label: "reverse swell into the next phrase", influence: "Floating Points", phases: ["build", "groove", "breakdown", "peak", "outro"], needs: [], bars: 1, at: "end", weight: 2 },
];

/** Moves that mean "these roles go silent in this range" (applied after notes). */
export const MUTING_MOVES: Partial<Record<MoveKind, Role[] | "all">> = {
  "kick-drop": ["kick"],
  "strip-to-motif": ["kick", "drums", "hats", "bass", "acid", "chords", "air"],
  "false-drop": ["kick", "drums", "bass", "acid"],
  "silence-gap": "all",
  // The last two beats of the bar: the tune drops out, the drums hold, the crowd shouts the hook.
  "chant-gap": ["bass", "acid", "chords", "texture", "motif", "air", "chops"],
};

/** Moves that rewrite the tune. Kept out of hooks so every hook is the same hook. */
const HOOK_LOCKED: MoveKind[] = [
  "motif-answer", "motif-octave", "acid-mutate", "chord-stabs", "strip-to-motif",
  "texture-swap", "pointillism", "vocal-chop", "bass-octave-bounce",
];

export type MoveOptions = { banned?: MoveKind[] };

function roleAt(section: LaidOutSection, role: Role, barInSection: number): boolean {
  if (!section.roles.includes(role)) return false;
  const enters = section.enters?.[role] ?? section.blueprint.enters?.[role] ?? 0;
  return barInSection >= Math.round(enters * section.lengthBars);
}

export function scheduleMoves(
  sections: LaidOutSection[],
  journey: Journey,
  rng: SeededRandom,
  liberties: Liberties,
  opts: MoveOptions = {},
): Move[] {
  const banned = new Set(opts.banned ?? []);
  let dropsSoFar = 0;
  const moves: Move[] = [];
  const add = (m: Move): void => {
    moves.push(m);
  };

  sections.forEach((s, index) => {
    const id = s.blueprint.id;
    const next = sections[index + 1];
    const end = s.startBar + s.lengthBars;

    // --- Structural moves: the big, deliberate events -----------------------
    if (id === "first-light" && s.roles.includes("motif")) {
      const bar = s.startBar + Math.round((s.blueprint.enters?.motif ?? 0.5) * s.lengthBars);
      add({ kind: "motif-answer", bar, bars: 4, label: "the hook whispers (foreshadow)", influence: "5am33r", sectionIndex: index });
    }
    if (id === "ground") {
      const label = liberties.bassEntry === "late" ? "impact: the bass finally arrives" : "impact: the ground arrives";
      add({ kind: "impact", bar: s.startBar, bars: 1, label, influence: "5am33r", sectionIndex: index });
    }
    if (id === "moment" || id === "second-wind" || id === "sunlight") {
      const isFake = id === "moment" && journey.falseDrop;
      if (isFake) {
        add({ kind: "false-drop", bar: s.startBar, bars: 4, label: "false drop: floor pulled for 4 bars", influence: "Skrillex", sectionIndex: index });
        add({ kind: "impact", bar: s.startBar + 4, bars: 1, label: "the real drop", influence: "Skrillex", sectionIndex: index });
      } else {
        add({ kind: "impact", bar: s.startBar, bars: 1, label: id === "moment" ? "impact: THE MOMENT" : "impact", influence: "Skrillex", sectionIndex: index });
      }
    }
    // --- Bass mode: drops, builds, crowd gaps, the VIP switch ----------------
    if (s.blueprint.drop) {
      const label = dropsSoFar === 0 ? "THE DROP: the hook lands"
        : id === "hook-final" ? "last drop: the hook one more time" : "drop: the hook again";
      add({ kind: "impact", bar: s.startBar, bars: 1, label, influence: "Grime", sectionIndex: index });
      dropsSoFar++;
      for (let at = 7; at < s.lengthBars; at += 16) {
        add({ kind: "chant-gap", bar: s.startBar + at, bars: 1, label: "crowd gap: the tune drops out for two beats, they shout the hook", influence: "5am33r", sectionIndex: index });
      }
    }
    if (id === "hook-2") {
      add({ kind: "bass-switch", bar: s.startBar, bars: s.lengthBars, label: "VIP switch: same hook, new bassline", influence: "Grime", sectionIndex: index });
    }
    if (id === "pre-hook") {
      const bars = s.lengthBars >= 16 ? 8 : 4;
      add({ kind: "build-roll", bar: end - bars, bars, label: `snare roll: quarters to 32nds over ${bars} bars`, influence: "Grime", sectionIndex: index });
    }

    if (next && (next.blueprint.drop || next.blueprint.id === "moment" || next.blueprint.id === "ground" || next.blueprint.id === "second-wind")) {
      // Drop straight after a drop: a short lift, not an 8-bar riser over the hook.
      const riserBars = s.blueprint.drop ? 2 : Math.min(8, s.lengthBars);
      add({ kind: "riser", bar: end - riserBars, bars: riserBars, label: `riser (${riserBars} bars)`, influence: "Skrillex", sectionIndex: index });
      if (liberties.silenceBeforeDrop) {
        add({ kind: "silence-gap", bar: end - 1, bars: 1, label: "one beat of total silence", influence: "Skrillex", sectionIndex: index });
      }
    }
    if (next && next.blueprint.phase === "breakdown" && s.blueprint.phase !== "breakdown") {
      add({ kind: "tape-stop", bar: end - 1, bars: 1, label: "tape stop into the breakdown", influence: "Aphex Twin", sectionIndex: index });
    }

    // --- Fill every slot so nothing sits still -------------------------------
    if (s.blueprint.steady) return; // DJ intro/outro: steady for mixing
    const dense = s.blueprint.phase === "groove" || s.blueprint.phase === "peak";
    const slot = liberties.moveEvery;
    let lastKind: MoveKind | null = null;
    for (let slotStart = s.startBar; slotStart < end; slotStart += slot) {
      const slotEnd = Math.min(end, slotStart + slot);
      const existing = moves.filter((m) => m.bar >= slotStart && m.bar < slotEnd);
      const want = existing.length === 0 ? 1 : 0;
      // Let a fresh groove breathe for its first 8 bars; later, hotter
      // sections stack a second move now and then.
      const settling = dense && slotStart === s.startBar;
      const extra = !settling && rng.chance(s.blueprint.intensity * 0.5) ? 1 : 0;
      for (let k = 0; k < want + extra; k++) {
        const barsFor = (d: MoveDef): number[] => {
          const options =
            d.at === "start" ? [slotStart]
            : d.at === "end" ? [slotEnd - d.bars]
            : Array.from({ length: Math.max(0, slotEnd - d.bars - slotStart + 1) }, (_, i) => slotStart + i);
          return options.filter((bar) => {
            if (bar < slotStart || bar + d.bars > slotEnd) return false;
            if (!d.needs.every((r) => roleAt(s, r, bar - s.startBar))) return false;
            // Never stack two moves of the same kind or on top of a structural hit.
            if (moves.some((m) => m.kind === d.kind && m.bar < bar + d.bars && bar < m.bar + m.bars)) return false;
            return !moves.some((m) => m.bar === bar && (m.kind === "silence-gap" || m.kind === "riser" || m.kind === "false-drop"));
          });
        };
        const possible = MOVE_DEFS.filter((d) =>
          d.phases.includes(s.blueprint.phase) && !banned.has(d.kind) &&
          !(s.blueprint.lockHook && HOOK_LOCKED.includes(d.kind)) && barsFor(d).length > 0);
        // Avoid repeating the last move, unless it's the only thing that fits.
        const fresh = possible.filter((d) => d.kind !== lastKind);
        const candidates = fresh.length > 0 ? fresh : possible;
        if (candidates.length === 0) break;
        const d = rng.weighted(candidates, (c) => c.weight);
        // Lean toward the back of the phrase, where tension wants to go.
        const options = barsFor(d);
        const bar = rng.weighted(options, (b) => 1 + (b - slotStart) ** 2);
        add({ kind: d.kind, bar, bars: d.bars, label: d.label, influence: d.influence, sectionIndex: index });
        lastKind = d.kind;
      }
    }
  });

  return moves.sort((a, b) => a.bar - b.bar || a.kind.localeCompare(b.kind));
}

/** True when a move of `kind` covers absolute bar `bar`. */
export function moveAt(moves: Move[], kind: MoveKind, bar: number): Move | undefined {
  return moves.find((m) => m.kind === kind && bar >= m.bar && bar < m.bar + m.bars);
}

// ---------------------------------------------------------------------------
// Automation notes
// ---------------------------------------------------------------------------

type AutoTemplate = { role: Role; target: string; shape: string; from: number; to: number; influence?: Influence };

// from/to are fractions of the section. Space comes from the set's shared
// return tracks (A = reverb, B = delay), so automation rides the sends.
// "Auto Filter" targets get an Auto Filter loaded on that track, only then.
const SECTION_AUTOMATION: Record<Phase, AutoTemplate[]> = {
  intro: [
    { role: "texture", target: "Auto Filter cutoff", shape: "300 Hz -> 6 kHz, slow exponential, the sun comes up", from: 0, to: 1 },
    { role: "field", target: "Send A (reverb)", shape: "high -> low as the city wakes", from: 0, to: 1 },
  ],
  build: [
    { role: "chords", target: "Auto Filter cutoff", shape: "30% -> 75%, open with each 8 bars", from: 0.5, to: 1 },
    { role: "hats", target: "track volume", shape: "-15 dB -> 0 dB fade in", from: 0, to: 0.5 },
    { role: "texture", target: "Send A (reverb)", shape: "pull it back 6 dB, make room", from: 0, to: 1 },
  ],
  groove: [
    { role: "bass", target: "Auto Filter cutoff", shape: "closed -> fully open over 8 bars", from: 0, to: 0.5 },
    { role: "acid", target: "Auto Filter cutoff + resonance", shape: "ride by hand, peak every 4 bars, never the same twice", from: 0, to: 1, influence: "Aphex Twin" },
    { role: "chords", target: "Auto Filter cutoff", shape: "breathe 40% <-> 70% every 4 bars", from: 0, to: 1, influence: "Floating Points" },
  ],
  breakdown: [
    { role: "texture", target: "Send A (reverb)", shape: "up to full, let it bloom", from: 0, to: 1 },
    { role: "air", target: "track pan", shape: "hard left <-> hard right every bar", from: 0, to: 0.5, influence: "Stockhausen" },
    { role: "motif", target: "Send B (delay)", shape: "creep up over the last 4 bars, then cut dead", from: 0.75, to: 1, influence: "Four Tet" },
  ],
  peak: [
    { role: "acid", target: "Auto Filter cutoff", shape: "climb 8 bars, scream bars 9-16, settle", from: 0, to: 0.5, influence: "Aphex Twin" },
    { role: "motif", target: "Send A (reverb)", shape: "+6 dB as the hook goes big", from: 0, to: 1, influence: "Paul Kalkbrenner" },
    { role: "bass", target: "Saturator drive", shape: "+3 dB on the last 8 bars", from: 0.75, to: 1 },
  ],
  outro: [
    { role: "chords", target: "Auto Filter cutoff", shape: "close slowly to 25%", from: 0, to: 1 },
    { role: "field", target: "track volume", shape: "+6 dB as the beat walks away", from: 0, to: 1 },
    { role: "motif", target: "Send B (delay)", shape: "open up on the last note and let it ring into silence", from: 0.75, to: 1, influence: "Four Tet" },
  ],
};

const MOVE_AUTOMATION: Partial<Record<MoveKind, AutoTemplate>> = {
  riser: { role: "texture", target: "Auto Filter high-pass", shape: "20 Hz -> 400 Hz with the riser, snap back on the drop", from: 0, to: 1, influence: "Skrillex" },
  "tape-stop": { role: "texture", target: "Auto Filter cutoff + track volume", shape: "dive to nothing in one bar (or use a tape-stop plugin)", from: 0, to: 1, influence: "Aphex Twin" },
  pointillism: { role: "air", target: "track pan", shape: "jump to a new spot on every note", from: 0, to: 1, influence: "Stockhausen" },
  "delay-throw": { role: "motif", target: "Send B (delay)", shape: "spike on the last note only (dub throw)", from: 0, to: 1, influence: "Four Tet" },
  "vocal-chop": { role: "vocal", target: "Send B (delay)", shape: "stutter it on and off in 1/16s", from: 0, to: 1, influence: "Fred again.." },
};

export function planAutomation(
  sections: LaidOutSection[],
  moves: Move[],
  rng: SeededRandom,
  band: Set<Role>,
): AutomationMove[] {
  const out: AutomationMove[] = [];
  const push = (t: AutoTemplate, startBar: number, lengthBars: number): void => {
    if (lengthBars < 1) return;
    out.push({
      startBar,
      lengthBars,
      trackName: trackFor(t.role).name,
      target: t.target,
      shape: t.shape,
      ...(t.influence ? { influence: t.influence } : {}),
    });
  };

  for (const s of sections) {
    if (s.blueprint.steady) continue; // DJs need the intro/outro untouched
    const pool = SECTION_AUTOMATION[s.blueprint.phase].filter((t) => s.roles.includes(t.role));
    const count = Math.min(pool.length, s.blueprint.intensity > 0.5 ? 2 : rng.pick([1, 2]));
    for (const t of rng.shuffle(pool).slice(0, count)) {
      const from = s.startBar + Math.floor((t.from * s.lengthBars) / 4) * 4;
      const to = s.startBar + Math.ceil((t.to * s.lengthBars) / 4) * 4;
      push(t, from, Math.max(1, to - from));
    }
  }
  for (const m of moves) {
    const t = MOVE_AUTOMATION[m.kind];
    if (t && band.has(t.role)) push(t, m.bar, m.bars);
  }
  return out.sort((a, b) => a.startBar - b.startBar);
}

/**
 * Packs automation notes onto two lanes without overlaps (overlapping
 * arrangement clips on one track would overwrite each other in Live).
 */
export function packLanes<T extends { startBar: number; lengthBars: number }>(
  items: T[],
  laneCount: number,
): { lane: number; item: T }[] {
  const freeAt = new Array<number>(laneCount).fill(0);
  const placed: { lane: number; item: T }[] = [];
  for (const item of [...items].sort((a, b) => a.startBar - b.startBar)) {
    const lane = freeAt.findIndex((f) => f <= item.startBar);
    if (lane < 0) continue;
    freeAt[lane] = item.startBar + item.lengthBars;
    placed.push({ lane, item });
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Mix notes
// ---------------------------------------------------------------------------

const PHASE_MIX: Record<Phase, string> = {
  intro: "let it breathe, no compression. HPF the field recording ~150 Hz",
  build: "hats high and quiet. HPF Chords ~200 Hz until the bass arrives",
  groove: "kick + sub own everything under 120 Hz: HPF the rest, sub in mono, light sidechain on Chords and Pad",
  breakdown: "the low end can leave, that is the point. EQ the reverb return: cut lows, dip 300-500 Hz",
  peak: "loudest, not most crowded: if two parts fight in the mids, mute one. Check in mono",
  outro: "ease the master down 1-2 dB, keep the tail long so it loops back to bar 1",
};

// Bass mode sections get their own advice (DJ-facing intro/outro, vocal room in verses).
const ID_MIX: Record<string, string> = {
  "dj-intro": "DJ intro: drums dry and steady, no filter sweeps or volume rides on the kick: the DJ beatmatches on this",
  "verse-1": "verse: the mids belong to the voice. Chords low and quiet, cut 1-4 kHz on anything that fights the vocal",
  "verse-2": "verse: the mids belong to the voice. Chords low and quiet, cut 1-4 kHz on anything that fights the vocal",
  "pre-hook": "build: high-pass everything but the snare roll up to ~300 Hz over the last 4 bars, let go on the drop",
  "hook-1": "drop: kick and sub mono and loud, sidechain the bass to the kick, then check it on a phone speaker: the hook has to survive there",
  "hook-2": "VIP drop: the new bassline sits at the same level as Hook 1's, so the DJ doesn't have to touch the EQ",
  "hook-final": "last drop: same levels as Hook 1, more layers but no louder. Check in mono",
  "switch-up": "switch-up: the groove changes, the low end doesn't. Same sub level as the hooks",
  "dj-outro": "DJ outro: drums at full level to the last bar, no fade: the DJ fades, not you",
};

export function mixNote(section: LaidOutSection): string {
  const parts = [ID_MIX[section.blueprint.id] ?? PHASE_MIX[section.blueprint.phase]];
  const r = new Set(section.roles);
  if (r.has("acid") && r.has("chords")) parts.push("Acid + Chords share the mids: dip Chords 1-2 kHz while Acid plays");
  if (r.has("motif") && r.has("air")) parts.push("Lead on top, Arp 4-6 dB under it");
  if (r.has("chops")) parts.push("Vocal Chops: high-pass ~200 Hz, short reverb send so they stay punchy");
  if (r.has("vocal")) parts.push("Vocal: de-ess, and carve 2-4 kHz out of Chords");
  return `MIX · ${parts.join(" · ")}`;
}
