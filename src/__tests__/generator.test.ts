import { describe, it, expect } from "vitest";
import { generateSet } from "../generator.js";
import { GENRE_LIST, getTemplate } from "../templates.js";
import {
  type TapelineParams,
  type PhraseLengthBars,
  TRANSITION_TIMER_TRACK,
  SCENE_NOTES_TRACK,
} from "../types.js";

function params(overrides: Partial<TapelineParams> = {}): TapelineParams {
  return {
    genreId: "5am33r",
    durationSeconds: 240,
    bpm: 128,
    phraseLengthBars: 16,
    energyCurve: "wave",
    randomness: 35,
    seed: "test-seed",
    ...overrides,
  };
}

const PHRASES: PhraseLengthBars[] = [8, 16, 32];
const DURATIONS_SECONDS = [220, 240, 300, 420];

describe("deterministic seeded generation", () => {
  it("produces identical output for the same params + seed", () => {
    const a = generateSet(params());
    const b = generateSet(params());
    expect(b).toEqual(a);
  });

  it("is deterministic even without an explicit seed (derived from params)", () => {
    const base = params();
    delete (base as { seed?: string }).seed;
    expect(generateSet(base)).toEqual(generateSet(base));
  });

  it("randomizes blank duration as non-integer seconds within the generated range", () => {
    const base = params({ seed: "blank-duration" });
    delete (base as { durationSeconds?: number }).durationSeconds;
    const set = generateSet(base);
    expect(set.summary.durationSeconds).toBeGreaterThan(60);
    expect(set.summary.durationSeconds).toBeLessThanOrEqual(300);
    expect(Number.isInteger(set.summary.durationSeconds)).toBe(false);
  });

  it("changes output when the seed changes", () => {
    const a = generateSet(params({ seed: "alpha" }));
    const b = generateSet(params({ seed: "beta" }));
    // Different seeds should differ somewhere (names, lengths, or density).
    expect(JSON.stringify(b)).not.toEqual(JSON.stringify(a));
  });

  it("different seeds can choose different recipes or rosters", () => {
    const variants = new Set(
      ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"].map((seed) => {
        const set = generateSet(params({ seed, randomness: 100 }));
        return `${set.summary.recipeName}|${set.summary.activeTrackRoster.join(",")}`;
      }),
    );
    expect(variants.size).toBeGreaterThan(1);
  });
});

describe("all generated sections align to the phrase length", () => {
  for (const genre of GENRE_LIST) {
    for (const phrase of PHRASES) {
      it(`${genre.name} @ ${phrase}-bar phrases`, () => {
        const set = generateSet(
          params({ genreId: genre.id, bpm: genre.defaultBpm, phraseLengthBars: phrase }),
        );
        for (const s of set.sections) {
          expect(s.startBar % phrase).toBe(0);
          expect(s.lengthBars % phrase).toBe(0);
          expect(s.lengthBars).toBeGreaterThan(0);
        }
        for (const clip of set.clips) {
          expect(clip.startBar % phrase).toBe(0);
          expect(clip.lengthBars % phrase).toBe(0);
        }
        // Total equals the sum of section lengths and is phrase-aligned.
        const sum = set.sections.reduce((n, s) => n + s.lengthBars, 0);
        expect(set.totalBars).toBe(sum);
        expect(set.totalBars % phrase).toBe(0);
      });
    }
  }
});

describe("BPM stays within the genre range", () => {
  for (const genre of GENRE_LIST) {
    const [min, max] = genre.bpmRange;
    it(`${genre.name}: clamps below the range`, () => {
      const set = generateSet(params({ genreId: genre.id, bpm: min - 50 }));
      expect(set.bpm).toBe(min);
    });
    it(`${genre.name}: clamps above the range`, () => {
      const set = generateSet(params({ genreId: genre.id, bpm: max + 50 }));
      expect(set.bpm).toBe(max);
    });
    it(`${genre.name}: passes through an in-range value`, () => {
      const set = generateSet(params({ genreId: genre.id, bpm: genre.defaultBpm }));
      expect(set.bpm).toBeGreaterThanOrEqual(min);
      expect(set.bpm).toBeLessThanOrEqual(max);
    });
  }
});

describe("transition timer events never exceed their section length", () => {
  for (const genre of GENRE_LIST) {
    for (const phrase of PHRASES) {
      for (const durationSeconds of DURATIONS_SECONDS) {
        it(`${genre.name} @ ${phrase} bars / ${durationSeconds} sec`, () => {
          const set = generateSet(
            params({
              genreId: genre.id,
              bpm: genre.defaultBpm,
              phraseLengthBars: phrase,
              durationSeconds,
              randomness: 80,
            }),
          );
          for (const event of set.timerEvents) {
            const section = set.sections[event.sectionIndex];
            expect(section).toBeDefined();
            const within = event.bar - (section as { startBar: number }).startBar;
            expect(within).toBeGreaterThanOrEqual(0);
            expect(within).toBeLessThan((section as { lengthBars: number }).lengthBars);
          }
        });
      }
    }
  }
});

describe("intelligent arrangement metadata and invariants", () => {
  it("reports the recipe, selected roster, and surprise list", () => {
    const set = generateSet(params({ randomness: 100, seed: "metadata" }));
    expect(set.summary.recipeName).toBeTruthy();
    expect(set.summary.activeTrackRoster).toContain(TRANSITION_TIMER_TRACK);
    expect(set.summary.activeTrackRoster).toContain(SCENE_NOTES_TRACK);
    expect(set.summary.surpriseEvents).toEqual(
      set.surpriseEvents.map((event) => `${event.name} @ bar ${event.bar + 1}`),
    );
  });

  it("only creates clips on selected roster tracks", () => {
    const set = generateSet(params({ randomness: 100, seed: "roster" }));
    const roster = new Set(set.tracks.map((track) => track.name));
    for (const clip of set.clips) {
      expect(roster.has(clip.trackName)).toBe(true);
    }
  });

  it("keeps surprise events inside their sections", () => {
    const set = generateSet(params({ randomness: 100, seed: "surprises" }));
    for (const event of set.surpriseEvents) {
      const section = set.sections[event.sectionIndex];
      expect(section).toBeDefined();
      const s = section as { startBar: number; lengthBars: number };
      expect(event.bar).toBeGreaterThanOrEqual(s.startBar);
      expect(event.bar).toBeLessThan(s.startBar + s.lengthBars);
    }
  });

  it("does not round arrangement length above the requested seconds", () => {
    const set = generateSet(params({ durationSeconds: 241.7, seed: "duration-floor" }));
    const actualSeconds = (set.totalBars * 4 * 60) / set.bpm;
    expect(actualSeconds).toBeLessThanOrEqual(set.summary.durationSeconds);
  });
});

describe("5am33r Mode keeps bass out of the opening section", () => {
  const roleByTrack = new Map(getTemplate("5am33r").tracks.map((t) => [t.name, t.role]));

  for (const phrase of PHRASES) {
    for (const randomness of [0, 35, 100]) {
      it(`@ ${phrase}-bar phrases, randomness ${randomness}`, () => {
        const set = generateSet(
          params({ genreId: "5am33r", phraseLengthBars: phrase, randomness }),
        );
        const first = set.sections[0];
        expect(first).toBeDefined();
        const firstSection = first as { activeRoles: string[]; lengthBars: number };

        // Reported active roles must not include bass.
        expect(firstSection.activeRoles).not.toContain("bass");

        // No bass-role clip may sit inside the opening section.
        const bassClipsInOpening = set.clips.filter(
          (c) => roleByTrack.get(c.trackName) === "bass" && c.startBar < firstSection.lengthBars,
        );
        expect(bassClipsInOpening).toHaveLength(0);
      });
    }
  }
});
