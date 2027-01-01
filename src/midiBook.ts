// Your MIDI packs as a book of progressions and bass grooves. Stored
// key-free (relative to the pack's tonic), then fitted into each run's key:
// roots become scale degrees, voicings keep their shape (the 9ths, 11ths and
// sus chords that make them sound produced), and any note outside the run's
// scale is nudged to the nearest scale note so chords and hook never clash.
// Out-of-key colour stays the job of the borrowed-chords liberty.
//
// Only producer packs (chord packs, progression packs, basslines) go in.
// Full-song MIDI files are left alone: borrowing those would make covers.

import { type KeyInfo } from "./types.js";
import { type MidiNote } from "./midi.js";

export type BookChord = { pcs: number[]; bass: number };
export type BookProgression = { id: string; name: string; minor: boolean; chords: BookChord[] };
export type BookBassline = { id: string; name: string; minor: boolean; notes: { at: number; dur: number; offset: number }[] };
export type MidiBook = { progressions: BookProgression[]; basslines: BookBassline[] };

const NOTE: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const pcOf = (name: string): number => {
  const base = NOTE[name[0]!.toLowerCase()] ?? 0;
  const acc = name.slice(1);
  return (base + (acc === "#" ? 1 : acc === "b" ? -1 : 0) + 12) % 12;
};
const mod12 = (n: number): number => ((n % 12) + 12) % 12;

/** The pack's key, read from folder or file names. Null when it doesn't say. */
export function keyFromPath(path: string): { tonic: number; minor: boolean } | null {
  // Unison chord pack: ".../01 - C Major - A Minor/.../Minor Progressions/..."
  const unison = /\d\d - ([A-G][b#]?) Major - ([A-G][b#]?) Minor/.exec(path);
  if (unison) {
    const minor = /minor prog/i.test(path);
    return { tonic: pcOf(minor ? unison[2]! : unison[1]!), minor };
  }
  // Basslines: "UNISON_Marmite (130 BPM - Em).mid"
  const bass = /- ([A-G][b#]?)(m)?\)\.mid$/i.exec(path);
  if (bass) return { tonic: pcOf(bass[1]!), minor: bass[2] === "m" };
  // Slate Digital: "SD_EDM_49_124_Gm.mid", "SD_EDM_03_154_B.mid"
  const sd = /_([A-G][b#]?)(m)?\.mid$/i.exec(path);
  if (sd) return { tonic: pcOf(sd[1]!), minor: sd[2] === "m" };
  // "... - F Min.mid", "... C Maj.mid"
  const word = /[ _-]([A-G][b#]?) ?(min|maj|minor|major)\b/i.exec(path);
  if (word) return { tonic: pcOf(word[1]!), minor: /^min/i.test(word[2]!) };
  return null;
}

/** Chords = notes that start together (3+ pitch classes). Repeats of the same chord merge. */
export function chordsFromNotes(notes: MidiNote[], tonic: number): BookChord[] {
  const groups = new Map<number, MidiNote[]>();
  for (const n of notes) {
    const at = Math.round(n.start * 4) / 4;
    groups.set(at, [...(groups.get(at) ?? []), n]);
  }
  const out: BookChord[] = [];
  for (const at of [...groups.keys()].sort((a, b) => a - b)) {
    const g = groups.get(at)!;
    const pcs = [...new Set(g.map((n) => mod12(n.pitch - tonic)))];
    if (pcs.length < 3) continue;
    const bass = mod12(Math.min(...g.map((n) => n.pitch)) - tonic);
    const last = out[out.length - 1];
    if (last && last.bass === bass && last.pcs.join() === pcs.join()) continue;
    out.push({ pcs, bass });
  }
  return out.slice(0, 8);
}

/** Two bars of a bassline as onsets, lengths and semitones from the pack's tonic. */
export function bassGrooveFromNotes(notes: MidiNote[], tonic: number): BookBassline["notes"] {
  // Mono bass only: on stacked notes keep the lowest.
  const first = notes.find((n) => n.start < 64);
  if (!first) return [];
  const origin = Math.floor(first.start / 4) * 4;
  const out: BookBassline["notes"] = [];
  for (const n of notes) {
    const at = n.start - origin;
    if (at < 0 || at >= 8) continue;
    if (out.length && Math.abs((out[out.length - 1] as { at: number }).at - at) < 0.01) continue;
    out.push({ at: Math.round(at * 1000) / 1000, dur: Math.round(Math.min(n.duration, 8 - at) * 1000) / 1000, offset: n.pitch - 36 - tonic });
  }
  return out;
}

function nearestScalePc(key: KeyInfo, pc: number): number {
  const scale = key.intervals.map((i) => mod12(key.root + i));
  if (scale.includes(pc)) return pc;
  for (const d of [1, -1, 2, -2]) if (scale.includes(mod12(pc + d))) return mod12(pc + d);
  return pc;
}

/** Scale degree whose note is closest to this pitch class. */
export function degreeOf(key: KeyInfo, pc: number): number {
  const snapped = nearestScalePc(key, mod12(pc));
  const idx = key.intervals.findIndex((i) => mod12(key.root + i) === snapped);
  return idx < 0 ? 0 : idx;
}

/** A book progression in the run's key: scale degrees plus the pack's voicing per degree. */
export function fitProgression(key: KeyInfo, prog: BookProgression): { degrees: number[]; voices: Map<number, number[]> } {
  const degrees: number[] = [];
  const voices = new Map<number, number[]>();
  for (const c of prog.chords) {
    const degree = degreeOf(key, key.root + c.bass);
    degrees.push(degree);
    if (!voices.has(degree)) {
      const pcs = [...new Set(c.pcs.map((pc) => nearestScalePc(key, mod12(key.root + pc))))];
      voices.set(degree, pcs);
    }
  }
  return { degrees, voices };
}

/** Moves a pitch to the nearest note of the run's scale (up to 2 semitones). */
export function snapPitch(key: KeyInfo, pitch: number): number {
  const pc = mod12(pitch);
  return pitch + (mod12(nearestScalePc(key, pc) - pc + 6) - 6);
}
