// Scans the sample library once and caches the result, so runs stay fast.
// One walk collects both: audio files that land in a pad category, and MIDI
// progressions and basslines from producer packs (see midiBook.ts). The cache
// is rebuilt when the library folder changes or after a week.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { classify, type SampleEntry } from "./library.js";
import { parseMidi } from "./midi.js";
import { bassGrooveFromNotes, chordsFromNotes, keyFromPath, type MidiBook } from "./midiBook.js";

const INDEX_VERSION = 2;
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

export type Library = { samples: SampleEntry[]; book: MidiBook };
type Cache = { version: number; root: string; scannedAt: number; samples: SampleEntry[]; book: MidiBook };

// Producer packs only. Single chords and "all chords" files aren't progressions.
const PROGRESSION = /progression|\bprog\b|chord ?pack/i;
const NOT_PROGRESSION = /single chords|\/1 triads\/|\/2 extended chords\/|borrowed & modal|all .*chords/i;
const BASSLINE = /bass ?lines?/i;

export async function loadLibrary(root: string, cachePath: string, force = false): Promise<Library | null> {
  if (!existsSync(root)) return null; // drive not plugged in
  const absolute = (c: { samples: SampleEntry[]; book: MidiBook }): Library => ({
    samples: c.samples.map((e) => ({ ...e, path: join(root, e.path) })),
    book: c.book,
  });
  if (!force) {
    try {
      const cache = JSON.parse(readFileSync(cachePath, "utf8")) as Cache;
      if (cache.version === INDEX_VERSION && cache.root === root && Date.now() - cache.scannedAt < MAX_AGE_MS) return absolute(cache);
    } catch {
      // no cache yet
    }
  }
  const samples: SampleEntry[] = [];
  const midiFiles: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    let items;
    try {
      items = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const it of items) {
      if (it.name.startsWith(".")) continue;
      const full = join(dir, it.name);
      if (it.isDirectory()) {
        await walk(full);
        continue;
      }
      const rel = relative(root, full);
      if (/\.midi?$/i.test(it.name)) {
        midiFiles.push(rel);
        continue;
      }
      if (classify(rel).length === 0) continue; // cheap name check first, stat only candidates
      try {
        const size = (await stat(full)).size;
        const cats = classify(rel, size);
        if (cats.length > 0) samples.push({ path: rel, size, cats });
      } catch {
        // unreadable file: skip
      }
    }
  };
  await walk(root);
  const book = await readBook(root, midiFiles.sort());
  try {
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ version: INDEX_VERSION, root, scannedAt: Date.now(), samples, book } satisfies Cache));
  } catch (e) {
    console.error("[tapeline] could not cache the sample index", e);
  }
  return absolute({ samples, book });
}

async function readBook(root: string, files: string[]): Promise<MidiBook> {
  const book: MidiBook = { progressions: [], basslines: [] };
  const seen = new Set<string>();
  for (const rel of files) {
    const p = rel.replace(/\\/g, "/");
    const isBass = BASSLINE.test(p);
    if (!isBass && (!PROGRESSION.test(p) || NOT_PROGRESSION.test(p))) continue;
    const key = keyFromPath(p);
    if (!key) continue;
    // Packs that repeat every progression in 12 keys: keep one copy.
    const dedupe = `${basename(dirname(p))}/${basename(p)}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    try {
      const notes = parseMidi(new Uint8Array(await readFile(join(root, rel))));
      const name = basename(p).replace(/\.midi?$/i, "");
      if (isBass) {
        const groove = bassGrooveFromNotes(notes, key.tonic);
        if (groove.length >= 3) book.basslines.push({ id: p, name, minor: key.minor, notes: groove });
      } else {
        const chords = chordsFromNotes(notes, key.tonic);
        if (chords.length >= 2) book.progressions.push({ id: p, name, minor: key.minor, chords });
      }
    } catch {
      // not a readable MIDI file: skip
    }
  }
  return book;
}
