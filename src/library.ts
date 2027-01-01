// Your sample library: sorts files into pad categories by their folder and
// file names, then picks one per pad for a run. Pure (no file system): the
// scan lives in sampleScan.ts.
//
// Picks follow the track: Calm leans on soft/real/vintage folders, Banger on
// house/EDM ones, Bass mode on trap/hip-hop, and kuthu tracks put parai and
// thavil one-shots on the tom pads. Same seed + same library = same samples.

import { SeededRandom } from "./random.js";
import { type GeneratedSet } from "./types.js";

export type SampleEntry = { path: string; size: number; cats: string[] };

type Rule = { cat: string; match: RegExp; not?: RegExp; maxSize: number };

const MB = 1024 * 1024;
// Pad hits must be single shots: no loops, fills or rolls.
const NOT_ONE_SHOT = /loop|bpm|tempo ?\d|\bfill|roll|groove|\bkit ?loop/;

const RULES: Rule[] = [
  { cat: "kick", match: /kick|bassdrum|bass drum/, not: /fx kick|kick ?roll/, maxSize: 1.5 * MB },
  { cat: "rim", match: /\brim|rimshot/, maxSize: 1 * MB },
  { cat: "snare", match: /snare/, not: /\brim|snare ?roll|fx snare/, maxSize: 1.5 * MB },
  { cat: "clap", match: /clap/, maxSize: 1.5 * MB },
  { cat: "tom", match: /\btoms?\b|\btom[ _-]?\d/, maxSize: 1.5 * MB },
  { cat: "closed hat", match: /closed ?hi ?-?hats?|hi ?-?hats? ?closed|hihats? house|closed hh|\bchh?\b|hat[ _-]?closed/, maxSize: 1 * MB },
  { cat: "open hat", match: /open ?hi ?-?hats?|hi ?-?hats? ?open|\bohh?\b|hat[ _-]?open/, maxSize: 2 * MB },
  { cat: "shaker", match: /shaker/, maxSize: 1 * MB },
  { cat: "ride", match: /\bride\b/, maxSize: 3 * MB },
  { cat: "parai", match: /parai|thappu/, not: /roll/, maxSize: 2 * MB },
  { cat: "thavil", match: /thavil|tavil|dholak|dholki/, maxSize: 1.5 * MB },
  { cat: "impact", match: /impact|\bboom\b|sub ?drop|downlifter/, maxSize: 8 * MB },
  { cat: "riser", match: /riser|uplift|sweep ?up|upsweep/, maxSize: 8 * MB },
  { cat: "reverse swell", match: /reverse|\bswell/, maxSize: 8 * MB },
  { cat: "tape stop", match: /tape ?stop|rewind|stop ?fx/, maxSize: 8 * MB },
];
const ONE_SHOT_CATS = new Set(["kick", "rim", "snare", "clap", "tom", "closed hat", "open hat", "shaker", "ride", "thavil", "parai"]);
const VOCAL = /vocal|\bvox\b|acapella|a cappella|chant|mantra/;
const NOT_VOCAL = /drum|kick|snare|perc|chord|string|synth|\bpad\b|bass|piano|guitar|flute/;

const AUDIO = /\.(wav|aiff?|flac)$/i;

/** Categories for one file, by its path relative to the library root. */
export function classify(relPath: string, size?: number): string[] {
  if (!AUDIO.test(relPath)) return [];
  const p = relPath.toLowerCase().replace(/\\/g, "/");
  const oneShot = !NOT_ONE_SHOT.test(p) || /one ?-?shots?/.test(p);
  const cats: string[] = [];
  for (const r of RULES) {
    if (!r.match.test(p) || r.not?.test(p)) continue;
    if (ONE_SHOT_CATS.has(r.cat) && !oneShot) continue;
    if (size !== undefined && size > r.maxSize) continue;
    cats.push(r.cat);
  }
  // Vocal phrases for the chop Simpler: loops are fine here, Slice mode cuts them up.
  if (VOCAL.test(p) && !NOT_VOCAL.test(p) && (size === undefined || (size > 60 * 1024 && size < 12 * MB))) cats.push("vocal");
  return cats;
}

/** Which category feeds each pad label. Kuthu tracks swap the toms for parai and thavil. */
function categoriesFor(label: string, kuthu: boolean): string[] {
  const l = label.toLowerCase();
  if (l.startsWith("low tom")) return kuthu ? ["parai", "tom"] : ["tom"];
  if (l.startsWith("high tom")) return kuthu ? ["thavil", "parai", "tom"] : ["tom"];
  return [l];
}

function tasteFor(set: GeneratedSet): RegExp {
  if (set.mode === "calm") return /soft|real|vintage|acoustic|organic|lo-?fi|analog/;
  if (set.mode === "banger") return /tech ?house|house|edm|top kicks|snappy|big room|techno/;
  return /trap|hip ?-?hop|808|drill|grime|dnb|future bass/;
}

export type PadPick = { label: string; path: string };

function weightFor(cat: string, e: SampleEntry, taste: RegExp): number {
  const p = e.path.toLowerCase();
  if (cat === "vocal") {
    // Slice mode needs a phrase, not a single syllable.
    return (/phrase|acapella|a cappella|hook|chant|mantra|lyric/.test(p) ? 6 : 1) * (e.size < 300 * 1024 ? 0.15 : 1);
  }
  return (taste.test(p) ? 4 : 1) * (/(^|\/)drums\//.test(p) ? 2 : 1) * (/one ?-?shot|\bhits?\b/.test(p) ? 2 : 1);
}

/**
 * Up to `n` different files for one pad, most likely first (weighted by the
 * track's taste and the curated DRUMS folder). The first one is the pick
 * when no LLM judge runs; the judge gets the whole shortlist.
 */
export function candidatesFor(
  library: SampleEntry[],
  label: string,
  set: GeneratedSet,
  scope: string,
  n: number,
  used: Set<string> = new Set(),
): SampleEntry[] {
  const kuthu = set.flavors?.main === "kuthu" || set.flavors?.switchTo === "kuthu";
  const taste = tasteFor(set);
  const rng = new SeededRandom(`${set.seed}:sample:${scope}:${label}`);
  for (const cat of categoriesFor(label, kuthu)) {
    let pool = library.filter((e) => e.cats.includes(cat) && !used.has(e.path));
    if (pool.length === 0) continue;
    const out: SampleEntry[] = [];
    while (out.length < n && pool.length > 0) {
      const pick = rng.weighted(pool, (e) => weightFor(cat, e, taste));
      out.push(pick);
      pool = pool.filter((e) => e !== pick);
    }
    return out;
  }
  return [];
}

/** One sample per label; never the same file twice in one track. */
export function pickSamples(library: SampleEntry[], labels: string[], set: GeneratedSet, scope: string, used: Set<string> = new Set()): PadPick[] {
  const out: PadPick[] = [];
  for (const label of labels) {
    const [pick] = candidatesFor(library, label, set, scope, 1, used);
    if (!pick) continue;
    used.add(pick.path);
    out.push({ label, path: pick.path });
  }
  return out;
}
