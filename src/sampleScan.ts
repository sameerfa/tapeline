// Scans the sample library once and caches the result, so runs stay fast.
// Only files that land in a category are kept in the index. The cache is
// rebuilt when the library folder changes or after a week.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { classify, type SampleEntry } from "./library.js";

const INDEX_VERSION = 1;
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

type Cache = { version: number; root: string; scannedAt: number; entries: SampleEntry[] };

export async function loadLibrary(root: string, cachePath: string, force = false): Promise<SampleEntry[] | null> {
  if (!existsSync(root)) return null; // drive not plugged in
  if (!force) {
    try {
      const cache = JSON.parse(readFileSync(cachePath, "utf8")) as Cache;
      if (cache.version === INDEX_VERSION && cache.root === root && Date.now() - cache.scannedAt < MAX_AGE_MS) {
        return cache.entries.map((e) => ({ ...e, path: join(root, e.path) }));
      }
    } catch {
      // no cache yet
    }
  }
  const entries: SampleEntry[] = [];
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
      if (classify(rel).length === 0) continue; // cheap name check first, stat only candidates
      try {
        const size = (await stat(full)).size;
        const cats = classify(rel, size);
        if (cats.length > 0) entries.push({ path: rel, size, cats });
      } catch {
        // unreadable file: skip
      }
    }
  };
  await walk(root);
  try {
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ version: INDEX_VERSION, root, scannedAt: Date.now(), entries } satisfies Cache));
  } catch (e) {
    console.error("[tapeline] could not cache the sample index", e);
  }
  return entries.map((e) => ({ ...e, path: join(root, e.path) }));
}
