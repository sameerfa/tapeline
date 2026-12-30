// Journeys: the shape of a 5am33r track, plus length layout that lands the
// climax near a target point: usually the golden ratio (about 62% in), but
// each run can aim somewhere else.

import { type Role } from "./types.js";
import { BLUEPRINTS, type SectionBlueprint } from "./templates.js";
import { SeededRandom } from "./random.js";
import { type ModeProfile } from "./modes.js";

export type Journey = {
  id: string;
  name: string;
  description: string;
  weight: number;
  order: string[];
  /** Override allowed lengths for some sections. */
  lengths?: Record<string, number[]>;
  /** The Moment opens with a stripped fake-out before the real drop. */
  falseDrop?: boolean;
};

export const JOURNEYS: Journey[] = [
  {
    id: "late-bass",
    name: "Late Bass Arrival",
    description: "Beauty and motion first, the low end pays off later.",
    weight: 4,
    order: ["first-light", "park-walk", "fountains", "ground", "sunlight", "held-breath", "moment", "afterglow", "walk-home"],
  },
  {
    id: "slow-burn",
    name: "Slow Burn",
    description: "A long, patient walk. Every layer earns its place.",
    weight: 2,
    order: ["first-light", "park-walk", "fountains", "ground", "sunlight", "held-breath", "moment", "afterglow", "walk-home"],
    lengths: { "park-walk": [32], fountains: [24], sunlight: [32] },
  },
  {
    id: "false-drop",
    name: "False Drop",
    description: "Builds to the moment, pulls the floor away, then really drops.",
    weight: 3,
    order: ["first-light", "park-walk", "fountains", "ground", "sunlight", "held-breath", "moment", "afterglow", "walk-home"],
    falseDrop: true,
  },
  {
    id: "two-peaks",
    name: "Two Peaks",
    description: "The moment, a melting tape dream, then a second wind.",
    weight: 2,
    order: [
      "first-light", "park-walk", "fountains", "ground", "sunlight", "held-breath",
      "moment", "tape-dream", "second-wind", "walk-home",
    ],
  },
  {
    id: "tape-dream",
    name: "Tape Dream",
    description: "Halfway through, the city melts into an ambient dream before the climb.",
    weight: 2,
    order: [
      "first-light", "park-walk", "fountains", "ground", "sunlight", "tape-dream",
      "held-breath", "moment", "afterglow", "walk-home",
    ],
  },
];

/** Bass mode song forms. Every section is a multiple of 8 bars. */
export const SONG_FORMS: Journey[] = [
  {
    id: "club-classic",
    name: "Club Classic",
    description: "Verse, build, hook, twice, then the switch-up and one last hook.",
    weight: 4,
    order: ["dj-intro", "verse-1", "pre-hook", "hook-1", "verse-2", "pre-hook", "hook-2", "switch-up", "pre-hook", "hook-final", "dj-outro"],
  },
  {
    id: "hook-first",
    name: "Hook First",
    description: "Straight to the hook after the intro, verses after. The room is hooked by minute one.",
    weight: 2,
    order: ["dj-intro", "pre-hook", "hook-1", "verse-1", "pre-hook", "hook-2", "switch-up", "hook-final", "dj-outro"],
  },
  {
    id: "double-hook",
    name: "Double Hook",
    description: "The hook lands, then drops again on a new bassline before anyone breathes.",
    weight: 2,
    order: ["dj-intro", "verse-1", "pre-hook", "hook-1", "hook-2", "verse-2", "switch-up", "pre-hook", "hook-final", "dj-outro"],
  },
];

export function chooseSongForm(rng: SeededRandom): Journey {
  return rng.weighted(SONG_FORMS, (f) => f.weight);
}

/**
 * Bass mode layout. DJs count in 16s and 32s, so: every section starts on an
 * 8-bar line, the first drop on a 32-bar line (bar 33, 65 or 97), every other
 * drop on a 16-bar line, and the track lasts a whole number of 16s. Of the
 * lengths that obey that, the seed picks one.
 */
export function layoutSong(form: Journey, rng: SeededRandom): LaidOutSection[] {
  const blueprints = form.order.map((id) => {
    const bp = BLUEPRINTS[id];
    if (!bp) throw new Error(`Unknown section ${id}`);
    return bp;
  });
  const valid: number[][] = [];
  const all: number[][] = [];
  const walk = (i: number, acc: number[]): void => {
    if (i === blueprints.length) {
      all.push(acc.slice());
      let start = 0;
      let firstDrop = true;
      for (let k = 0; k < blueprints.length; k++) {
        if (blueprints[k]!.drop) {
          if (start % (firstDrop ? 32 : 16) !== 0) return;
          firstDrop = false;
        }
        start += acc[k] as number;
      }
      if (start % 16 === 0 && start >= 112 && start <= 192) valid.push(acc.slice());
      return;
    }
    for (const len of blueprints[i]!.lengths) {
      acc.push(len);
      walk(i + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);
  const chosen = rng.pick(valid.length > 0 ? valid : all);

  let start = 0;
  return blueprints.map((bp, i) => {
    const lengthBars = chosen[i] as number;
    const roles: Role[] = [...bp.roles];
    for (const [role, p] of Object.entries(bp.maybe ?? {})) {
      if (rng.chance(p as number)) roles.push(role as Role);
    }
    const out: LaidOutSection = { blueprint: bp, name: bp.name, mood: bp.mood, startBar: start, lengthBars, roles };
    // A 32-bar intro teases the hook in its second half. A 16-bar one stays drums only.
    if (bp.id === "dj-intro" && lengthBars === 32) {
      const tease: Role[] = rng.chance(0.7) ? ["motif"] : ["chops"];
      out.roles.push(...tease);
      out.enters = Object.fromEntries(tease.map((r) => [r, 0.5]));
    }
    start += lengthBars;
    return out;
  });
}

export const GOLDEN = 0.618;

export function chooseJourney(rng: SeededRandom, profile: ModeProfile): Journey {
  return rng.weighted(JOURNEYS, (j) => profile.journeyWeights[j.id] ?? j.weight);
}

export type LaidOutSection = {
  blueprint: SectionBlueprint;
  /** Name and mood picked for this run. */
  name: string;
  mood: string;
  startBar: number;
  lengthBars: number;
  roles: Role[];
  /** Per-run entry points that override the blueprint's (fraction of the section). */
  enters?: Partial<Record<Role, number>>;
};

/**
 * Picks a length for every section. Of all allowed combinations, keeps the
 * ones whose climax ("The Moment") starts closest to the target (often the
 * golden ratio, sometimes not), then lets the seed choose among those.
 */
/** Small structural surprises so the same journey never has the same form. */
function varyOrder(order: string[], rng: SeededRandom, opts: LayoutOptions): string[] {
  let out = order.slice();
  if (!opts.intro) out = out.filter((id) => id !== "first-light");
  if (!opts.outro) out = out.filter((id) => id !== "walk-home");
  if (rng.chance(0.2)) out = out.filter((id) => id !== "park-walk");
  if (rng.chance(0.35)) out = out.map((id) => (id === "fountains" ? "crossing" : id));
  else if (rng.chance(0.25)) {
    const i = out.indexOf("fountains");
    if (i >= 0) out.splice(i + 1, 0, "crossing");
  }
  return out;
}

export type LayoutOptions = { climaxAt: number; intro: boolean; outro: boolean };

export function layoutJourney(
  journey: Journey,
  rng: SeededRandom,
  opts: LayoutOptions = { climaxAt: GOLDEN, intro: true, outro: true },
): LaidOutSection[] {
  const order = varyOrder(journey.order, rng, opts);
  const blueprints = order.map((id) => {
    const bp = BLUEPRINTS[id];
    if (!bp) throw new Error(`Unknown section ${id}`);
    return bp;
  });
  const options = blueprints.map((bp) => journey.lengths?.[bp.id] ?? bp.lengths);
  const momentIndex = blueprints.findIndex((bp) => bp.id === "moment");

  type Combo = { lengths: number[]; error: number };
  const combos: Combo[] = [];
  const walk = (i: number, acc: number[]): void => {
    if (i === options.length) {
      const total = acc.reduce((a, b) => a + b, 0);
      const before = acc.slice(0, momentIndex).reduce((a, b) => a + b, 0);
      combos.push({ lengths: acc.slice(), error: Math.abs(before / total - opts.climaxAt) });
      return;
    }
    for (const len of options[i] as number[]) {
      acc.push(len);
      walk(i + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);

  const best = Math.min(...combos.map((c) => c.error));
  const nearBest = combos.filter((c) => c.error <= best + 0.02);
  const chosen = rng.pick(nearBest).lengths;

  let start = 0;
  return blueprints.map((bp, i) => {
    const lengthBars = chosen[i] as number;
    const roles: Role[] = [...bp.roles];
    for (const [role, p] of Object.entries(bp.maybe ?? {})) {
      if (rng.chance(p as number)) roles.push(role as Role);
    }
    const name = bp.altNames && rng.chance(0.6) ? rng.pick(bp.altNames) : bp.name;
    const mood = bp.altMoods && rng.chance(0.6) ? rng.pick(bp.altMoods) : bp.mood;
    const out = { blueprint: bp, name, mood, startBar: start, lengthBars, roles };
    start += lengthBars;
    return out;
  });
}
