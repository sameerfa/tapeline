import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSet } from "../generator.js";
import { TRACKS } from "../templates.js";
import { GOLDEN } from "../arrangementRecipes.js";
import { freshSeed } from "../seed.js";
import { buildCueSheetHtml } from "../cueSheet.js";
import { BEATS_PER_BAR, type GeneratedSet, type Role } from "../types.js";

const SEEDS = Array.from({ length: 40 }, (_, i) => `test-seed-${i}`);
const sets = SEEDS.map((seed) => generateSet({ seed }));
const roleOf = new Map(TRACKS.map((t) => [t.name, t.role]));
const TONAL: Role[] = ["bass", "acid", "chords", "texture", "motif", "air"];

const clipsFor = (set: GeneratedSet, role: Role) => set.clips.filter((c) => roleOf.get(c.trackName) === role);
const absNotes = (set: GeneratedSet, role: Role) =>
  clipsFor(set, role).flatMap((c) =>
    c.notes.map((n) => ({ ...n, abs: c.startBar * BEATS_PER_BAR + n.startTime })),
  );

describe("variety and recall", () => {
  it("same seed gives the exact same track", () => {
    expect(generateSet({ seed: "golden-fountain-4821" })).toEqual(generateSet({ seed: "golden-fountain-4821" }));
  });

  it("different seeds give genuinely different tracks", () => {
    const fingerprints = new Set(
      sets.map((s) => JSON.stringify([s.key.label, s.bpm, s.journeyId, s.progression, clipsFor(s, "motif")[0]?.notes.slice(0, 6).map((n) => n.pitch)])),
    );
    expect(fingerprints.size).toBeGreaterThanOrEqual(36);
    expect(new Set(sets.map((s) => s.journeyId)).size).toBeGreaterThanOrEqual(4);
    // The groove recipe itself must vary, not just the key.
    expect(new Set(sets.map((s) => s.styleLabel)).size).toBeGreaterThanOrEqual(35);
    expect(new Set(sets.map((s) => s.sections.map((x) => x.name).join("|"))).size).toBeGreaterThanOrEqual(35);
  });

  afterEach(() => vi.restoreAllMocks());

  it("fresh seeds differ run to run even if Math.random repeats (the 'same stuff' bug)", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const seeds = new Set(Array.from({ length: 50 }, () => freshSeed()));
    expect(seeds.size).toBe(50);
  });

  it("uses the key, scale and BPM typed into the dialog", () => {
    const set = generateSet({ seed: "x", bpm: 140, key: { root: 9, mode: "Phrygian" } });
    expect(set.bpm).toBe(140);
    expect(set.key.label).toBe("A Phrygian");
    const live = { root: 2, intervals: [0, 2, 3, 5, 7, 9, 10], name: "Dorian" };
    // Root picked, scale on Auto: Live's scale fills the gap.
    expect(generateSet({ seed: "x", liveScale: live, key: { root: 4 } }).key.label).toBe("E Dorian");
  });
});

describe("Live safety", () => {
  it.each(SEEDS.map((seed, i) => [seed, i] as const))("%s: no overlapping clips on any track", (_seed, i) => {
    const set = sets[i] as GeneratedSet;
    for (const track of set.tracks) {
      const clips = set.clips.filter((c) => c.trackName === track.name).sort((a, b) => a.startBar - b.startBar);
      for (let k = 1; k < clips.length; k++) {
        const prev = clips[k - 1]!;
        expect(clips[k]!.startBar, `${track.name} @ ${clips[k]!.startBar}`).toBeGreaterThanOrEqual(prev.startBar + prev.lengthBars);
      }
    }
  });

  it("every note is valid MIDI and sits inside its clip", () => {
    const bad: string[] = [];
    for (const set of sets) {
      for (const c of [...set.clips, ...set.jam.clips.map((j) => ({ ...j, startBar: 0 }))]) {
        const end = c.lengthBars * BEATS_PER_BAR;
        for (const n of c.notes) {
          const ok =
            n.pitch >= 0 && n.pitch <= 127 &&
            n.velocity >= 1 && n.velocity <= 127 &&
            n.startTime >= 0 && n.duration > 0 &&
            n.startTime + n.duration <= end + 1e-9 &&
            (n.probability === undefined || (n.probability > 0 && n.probability <= 1));
          if (!ok) bad.push(`${set.seed} ${c.trackName} ${JSON.stringify(n)}`);
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("clips only land on this run's MIDI tracks, and automation points at them", () => {
    for (const set of sets) {
      const names = new Set(set.tracks.map((t) => t.name));
      for (const c of set.clips) expect(set.tracks.find((t) => t.name === c.trackName)?.kind).toBe("midi");
      for (const a of set.automation) expect(names.has(a.trackName), `${set.seed} ${a.trackName}`).toBe(true);
    }
  });

  it("Auto Filter is only loaded where an automation note uses it, and no track carries its own reverb", () => {
    for (const set of sets) {
      for (const t of set.tracks) {
        const needs = set.automation.some((a) => a.trackName === t.name && a.target.includes("Auto Filter"));
        expect(t.effects.includes("Auto Filter"), `${set.seed} ${t.name}`).toBe(needs);
        expect(t.effects.some((d) => /Reverb|Echo|Delay/.test(d))).toBe(false);
      }
    }
  });
});

describe("instruments vs effects", () => {
  it("bringing your own synths changes nothing but the instrument slot", () => {
    for (const seed of SEEDS.slice(0, 15)) {
      const live = generateSet({ seed, instruments: "live" });
      const own = generateSet({ seed, instruments: "own" });
      // Same notes, same automation jobs, same effects and sends on every track.
      expect(own.clips).toEqual(live.clips);
      expect(own.automation).toEqual(live.automation);
      expect(own.tracks.map(({ instrument: _i, ...t }) => t)).toEqual(live.tracks.map(({ instrument: _i, ...t }) => t));
      for (const t of own.tracks) {
        if (["bass", "acid", "chords", "texture", "motif", "air"].includes(t.role)) expect(t.instrument, t.name).toBeUndefined();
        if (t.role === "chops") expect(t.instrument).toBe("Simpler"); // sample drop zones stay
        if (["kick", "drums", "hats", "fx"].includes(t.role)) expect(t.drumPads?.length).toBeGreaterThan(0);
      }
    }
  });

  it("drum pads cover every drum note the track plays", () => {
    for (const set of sets) {
      for (const t of set.tracks.filter((x) => x.drumPads)) {
        const pads = new Set(t.drumPads!.map((p) => p.note));
        for (const c of set.clips.filter((x) => x.trackName === t.name)) {
          for (const n of c.notes) expect(pads.has(n.pitch), `${set.seed} ${t.name} note ${n.pitch}`).toBe(true);
        }
      }
    }
  });
});

describe("cue sheet", () => {
  it("lists every automation job, every mix hint and every section, with a checkbox per job", () => {
    for (const set of sets.slice(0, 15)) {
      const html = buildCueSheetHtml(set);
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      for (const a of set.automation) expect(html, `${set.seed} ${a.target}`).toContain(esc(a.shape));
      for (const sec of set.sections) expect(html).toContain(esc(sec.name));
      const boxes = (html.match(/type="checkbox"/g) ?? []).length;
      const mixJobs = set.mixNotes.reduce((n, m) => n + m.text.split(" · ").length, 0);
      expect(boxes).toBeGreaterThanOrEqual(set.automation.length + mixJobs);
      expect(html).toContain('data-id="mix-0-0"'); // mix hints are checkboxes, not plain text
    }
  });
});

describe("Calm vs Banger", () => {
  const calm = Array.from({ length: 60 }, (_, i) => generateSet({ seed: `mode-${i}`, mode: "calm" }));
  const banger = Array.from({ length: 60 }, (_, i) => generateSet({ seed: `mode-${i}`, mode: "banger" }));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const kickShare = (set: GeneratedSet) =>
    new Set(absNotes(set, "kick").map((n) => Math.floor(n.abs / BEATS_PER_BAR))).size / set.totalBars;

  it("the dialog's mode wins over the seed", () => {
    expect(calm.every((s) => s.mode === "calm")).toBe(true);
    expect(banger.every((s) => s.mode === "banger")).toBe(true);
  });

  it("bangers are faster, kick harder and are full of vocal chops; calm tracks breathe", () => {
    expect(avg(banger.map((s) => s.bpm))).toBeGreaterThan(avg(calm.map((s) => s.bpm)) + 8);
    expect(avg(banger.map(kickShare))).toBeGreaterThan(avg(calm.map(kickShare)) + 0.15);
    expect(avg(banger.map(kickShare))).toBeGreaterThan(0.6); // the kick carries a banger
    expect(banger.filter((s) => s.band.includes("chops")).length / banger.length).toBeGreaterThan(0.85);
    const chopLength = (sets: GeneratedSet[]) => avg(sets.flatMap((s) => absNotes(s, "chops").map((n) => n.duration)));
    expect(chopLength(calm)).toBeGreaterThan(2); // held vocal pads
    expect(chopLength(banger)).toBeLessThan(1); // short rhythmic chops
  });
});

describe("tendencies, not rules", () => {
  const many = Array.from({ length: 300 }, (_, i) => generateSet({ seed: `wide-${i}` }));

  it("every convention gets broken by some tracks", () => {
    const firstSectionHasBass = (s: GeneratedSet) => s.sections[0]!.roles.includes("bass");
    const broken = {
      "bass from the start": many.some(firstSectionHasBass),
      "no kick at all": many.some((s) => !s.band.includes("kick")),
      "no hook": many.some((s) => !s.band.includes("motif")),
      "no silence before the drop": many.some((s) => !s.moves.some((m) => m.kind === "silence-gap")),
      "no borrowed chord": many.some((s) => s.summary.borrowedChords.length === 0),
      "two borrowed chords": many.some((s) => s.summary.borrowedChords.length === 2),
      "no intro": many.some((s) => s.sections[0]!.phase !== "intro"),
      "no outro": many.some((s) => s.sections[s.sections.length - 1]!.phase !== "outro"),
      "climax far from the golden ratio": many.some((s) => Math.abs(s.summary.momentRatio - GOLDEN) > 0.1),
      "tempo outside 118-132": many.some((s) => s.bpm < 118 || s.bpm > 132),
      "plain major or phrygian": many.some((s) => /Major|Phrygian/.test(s.key.modeName)),
    };
    expect(Object.entries(broken).filter(([, seen]) => !seen).map(([name]) => name)).toEqual([]);
    // ...while the usual habits still show up most of the time.
    expect(many.filter((s) => s.band.includes("kick")).length / many.length).toBeGreaterThan(0.75);
    expect(many.filter((s) => !firstSectionHasBass(s)).length / many.length).toBeGreaterThan(0.6);
  });

  it("when the bass is meant to arrive late, it does", () => {
    for (const set of many.filter((s) => s.liberties.bassEntry === "late").slice(0, 40)) {
      const ground = set.sections.find((s) => s.id === "ground")!;
      const first = Math.min(...absNotes(set, "bass").map((n) => n.abs));
      expect(first).toBeGreaterThanOrEqual(ground.startBar * BEATS_PER_BAR - 0.1);
    }
  });

  it("nothing sits still longer than the run's own pace allows", () => {
    for (const set of sets) {
      const starts = [...new Set(set.moves.map((m) => m.bar))].sort((a, b) => a - b);
      const gaps = [starts[0]!, ...starts.slice(1).map((b, i) => b - starts[i]!), set.totalBars - starts[starts.length - 1]!];
      // Odd section lengths and a settling groove can stretch one gap a bit.
      expect(Math.max(...gaps), set.seed).toBeLessThanOrEqual(Math.max(16, 2 * set.liberties.moveEvery + 4));
    }
  });

  it("when a run goes for silence before the drop, it is really silent", () => {
    for (const set of sets.filter((s) => s.liberties.silenceBeforeDrop)) {
      const moment = set.sections.find((s) => s.id === "moment")!;
      const gapStart = moment.startBar * BEATS_PER_BAR - 1;
      const gapEnd = moment.startBar * BEATS_PER_BAR;
      for (const c of set.clips) {
        const role = roleOf.get(c.trackName);
        if (role === "guide" || role === "fx") continue;
        for (const n of c.notes) {
          const a = c.startBar * BEATS_PER_BAR + n.startTime;
          expect(a < gapEnd && a + n.duration > gapStart + 1e-6, `${set.seed} ${c.trackName}`).toBe(false);
        }
      }
    }
  });

  it("when a run loops back, the ending leads into bar 1", () => {
    for (const set of many.filter((s) => s.liberties.loopBackEnding).slice(0, 60)) {
      const outro = set.sections[set.sections.length - 1]!;
      if (outro.phase !== "outro") continue;
      const tex = clipsFor(set, "texture").find((c) => c.startBar === outro.startBar);
      if (!tex) continue;
      const lastBlock = (outro.lengthBars - 4) * BEATS_PER_BAR;
      const drone = Math.min(...tex.notes.filter((n) => n.startTime >= lastBlock).map((n) => n.pitch));
      const lastDegree = set.progression[set.progression.length - 1]!;
      expect(drone % 12).toBe((set.key.root + set.key.intervals[lastDegree]!) % 12);
    }
  });

  it("stays in the scale except inside the borrowed-chord windows", () => {
    const lydianF = { root: 5, intervals: [0, 2, 4, 6, 7, 9, 11], name: "Lydian" };
    for (const seed of SEEDS.slice(0, 20)) {
      const set = generateSet({ seed, liveScale: lydianF });
      expect(set.key.label).toBe("F Lydian");
      const allowed = new Set(lydianF.intervals.map((i) => (i + 5) % 12));
      // Humanising can nudge a note a few ms ahead of the bar line.
      const inBorrow = (abs: number): boolean =>
        set.summary.borrowedChords.some((b) => abs >= b.bar * BEATS_PER_BAR - 0.1 && abs < (b.bar + 4) * BEATS_PER_BAR);
      const foreign = new Set<number>();
      for (const role of TONAL) {
        for (const n of absNotes(set, role)) {
          if (allowed.has(n.pitch % 12)) continue;
          expect(inBorrow(n.abs), `${seed} ${role} ${n.pitch} @ ${n.abs}`).toBe(true);
          foreign.add(n.pitch % 12);
        }
      }
      expect(foreign.size).toBeLessThanOrEqual(set.summary.borrowedChords.length);
    }
  });

  it("no two bars of hats or acid in a groove are copies (polymeter + feel)", () => {
    for (const set of sets.slice(0, 10)) {
      const groove = set.sections.find((s) => s.phase === "groove" && s.roles.includes("acid"));
      if (!groove) continue;
      for (const role of ["hats", "acid"] as Role[]) {
        const clip = clipsFor(set, role).find((c) => c.startBar === groove.startBar);
        if (!clip) continue;
        const bar = (i: number) =>
          JSON.stringify(clip.notes.filter((n) => Math.floor(n.startTime / 4) === i).map((n) => [n.pitch, (n.startTime % 4).toFixed(3), n.velocity]));
        for (let i = 0; i + 1 < Math.min(8, groove.lengthBars); i++) {
          if (bar(i) === "[]") continue; // a deliberate silent bar is not a copy
          expect(bar(i), `${set.seed} ${role} bar ${i + 1}`).not.toBe(bar(i + 1));
        }
      }
    }
  });

  it("no guide lanes and no section names on music clips (the cue sheet and locators cover that)", () => {
    for (const set of sets) {
      expect(set.tracks.some((t) => t.role === "guide")).toBe(false);
      expect(set.clips.filter((c) => roleOf.get(c.trackName) !== "fx").every((c) => c.name === "")).toBe(true);
    }
  });

  it("plenty of moves, and FX events show up when FX is in the band", () => {
    for (const set of sets) {
      expect(set.moves.length).toBeGreaterThan(5);
      if (set.band.includes("fx")) expect(clipsFor(set, "fx").length).toBeGreaterThan(0);
    }
  });

  it("the band changes per run", () => {
    expect(new Set(sets.map((s) => [...s.band].sort().join(","))).size).toBeGreaterThanOrEqual(15);
    for (const set of sets) expect(set.band.filter((r) => !["fx", "field", "vocal"].includes(r)).length).toBeGreaterThanOrEqual(3);
  });

  it("the JAM scene has a 16-bar loop for every musical part in the band", () => {
    for (const set of sets) {
      const musical = set.band.filter((r) => !["fx", "field", "vocal"].includes(r));
      expect(set.jam.clips.length).toBe(musical.length);
      for (const j of set.jam.clips) {
        expect(j.lengthBars).toBe(16);
        expect(j.notes.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("Bass mode (grime, wave, kuthu)", () => {
  const bass = Array.from({ length: 40 }, (_, i) => generateSet({ seed: `club-${i}`, mode: "bass" }));
  const DRUMS: Role[] = ["kick", "drums", "hats", "fx"];
  const tuneBars = (set: GeneratedSet) =>
    set.clips.filter((c) => !DRUMS.includes(roleOf.get(c.trackName) as Role))
      .flatMap((c) => c.notes.map((n) => c.startBar + Math.floor(n.startTime / BEATS_PER_BAR)));

  it("is phrased for DJs: 8-bar sections, first drop on a 32-bar line, the rest on 16s", () => {
    for (const set of bass) {
      expect(set.sections.every((s) => s.startBar % 8 === 0 && s.lengthBars % 8 === 0)).toBe(true);
      const drops = set.sections.filter((s) => s.drop);
      expect(drops.length).toBeGreaterThanOrEqual(3);
      expect(drops[0]!.startBar % 32).toBe(0);
      expect(drops.every((d) => d.startBar % 16 === 0)).toBe(true);
      expect(set.totalBars % 16).toBe(0);
    }
  });

  it("opens on a kick and gives DJs drums-only bars to mix in and out", () => {
    for (const set of bass) {
      const firstKick = Math.min(...absNotes(set, "kick").map((n) => n.abs));
      expect(firstKick).toBeLessThan(0.01);
      const bars = tuneBars(set);
      expect(Math.min(...bars)).toBeGreaterThanOrEqual(16);
      expect(set.totalBars - 1 - Math.max(...bars)).toBeGreaterThanOrEqual(8);
      expect(set.dj!.introDrumBars).toBe(Math.min(...bars));
      expect(set.dj!.camelot).toMatch(/^(1[0-2]|[1-9])[AB]$/);
    }
  });

  it("every hook plays the same lead melody (that's what people sing back)", () => {
    for (const set of bass) {
      const hooks = set.sections.filter((s) => s.drop && s.roles.includes("motif"));
      const tune = (startBar: number) => absNotes(set, "motif")
        .filter((n) => n.abs >= startBar * BEATS_PER_BAR && n.abs < (startBar + 14) * BEATS_PER_BAR)
        .map((n) => `${n.pitch}@${Math.round((n.abs - startBar * BEATS_PER_BAR) * 4)}`); // on the 16th grid, ignoring human slop
      const first = tune(hooks[0]!.startBar);
      expect(first.length).toBeGreaterThan(8);
      for (const h of hooks.slice(1)) expect(tune(h.startBar)).toEqual(first);
    }
  });

  it("kuthu brings parai triplets, grime and wave stay on the 16th grid", () => {
    // Gaps between hits cancel out the drummer's lateness: a triplet gap is 1/3 or 2/3 of a beat.
    const tripletGap = (g: number) => Math.abs(g * 3 - Math.round(g * 3)) < 0.06 && Math.abs(g * 4 - Math.round(g * 4)) > 0.2;
    const kuthuBreaks = bass.filter((s) => s.sections.some((x) => x.name === "Kuthu Break"));
    expect(kuthuBreaks.length).toBeGreaterThan(10);
    for (const set of kuthuBreaks) {
      const brk = set.sections.find((x) => x.name === "Kuthu Break")!;
      const inBreak = absNotes(set, "drums").filter((n) => n.abs >= brk.startBar * 4 && n.abs < (brk.startBar + brk.lengthBars) * 4);
      const times = inBreak.map((n) => n.abs).sort((a, b) => a - b);
      const gaps = times.slice(1).map((t, k) => t - times[k]!).filter((g) => g > 0.1);
      expect(gaps.filter(tripletGap).length / gaps.length).toBeGreaterThan(0.5);
    }
    expect(new Set(bass.map((s) => s.styleLabel.split(" verses")[0])).size).toBe(3); // all three flavours lead
    expect(bass.every((s) => s.bpm >= 138 && s.bpm <= 150)).toBe(true);
  });

  it("no overlapping clips and valid MIDI", () => {
    for (const set of bass) {
      for (const track of set.tracks) {
        const clips = set.clips.filter((c) => c.trackName === track.name).sort((a, b) => a.startBar - b.startBar);
        for (let k = 1; k < clips.length; k++) expect(clips[k]!.startBar).toBeGreaterThanOrEqual(clips[k - 1]!.startBar + clips[k - 1]!.lengthBars);
      }
      for (const c of set.clips) for (const n of c.notes) {
        expect(n.pitch).toBeGreaterThanOrEqual(0);
        expect(n.pitch).toBeLessThanOrEqual(127);
        expect(n.startTime + n.duration).toBeLessThanOrEqual(c.lengthBars * BEATS_PER_BAR + 0.001);
      }
    }
  });
});

describe("pad placeholders", () => {
  it("every drum pad gets a valid, named, non-silent WAV", async () => {
    const { placeholderFileName, renderPlaceholder, wavBytes } = await import("../placeholders.js");
    const labels = TRACKS.flatMap((t) => t.drumPads ?? []).map((p) => p.label);
    const names = labels.map(placeholderFileName);
    expect(new Set(names).size).toBe(names.length); // no two pads share a file
    expect(names).toContain("low tom or perc.wav");
    for (const label of labels) {
      const s = renderPlaceholder(label);
      const peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      expect(peak).toBeGreaterThan(0.45);
      expect(peak).toBeLessThanOrEqual(0.5001);
      expect(Number.isFinite(s.reduce((a, b) => a + b, 0))).toBe(true);
      const wav = wavBytes(s);
      expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
      expect(wav.length).toBe(44 + s.length * 2);
    }
  });
});

describe("your sample library", () => {
  it("sorts files into pads by folder and name, keeping loops and rolls off the pads", async () => {
    const { classify } = await import("../library.js");
    expect(classify("DRUMS/Kicks/Techhouse Kicks/Kick 11.wav", 200_000)).toEqual(["kick"]);
    expect(classify("DRUMS/Kicks/Techhouse Kicks/Kick 11.wav.asd")).toEqual([]);
    expect(classify("DRUMS/Snares/Rim/PRRIMS1.wav", 50_000)).toContain("rim");
    expect(classify("DRUMS/Snares/Rim/PRRIMS1.wav", 50_000)).not.toContain("snare");
    expect(classify("DRUMS/Cymbals/Hihats Closed/Closed Hihat Hard/VMH1 Closed Hats 015.wav", 90_000)).toEqual(["closed hat"]);
    expect(classify("DRUMS/Cymbals/Hihats Open/Open Hihat Soft/oh 3.wav", 300_000)).toEqual(["open hat"]);
    expect(classify("Indian Samples/Earth Moments Indian Street Drummers WAV/EM_INDIAN STREET DRUMMERS_ONE SHOTS/EM_THAPPU_PARAI_GROUP_ONE SHOT_03.wav", 400_000)).toEqual(["parai"]);
    expect(classify("Indian Samples/Earth Moments Indian Street Drummers WAV/EM_INDIAN STREET DRUMMERS_ONE SHOTS/EM_THAPPU_PARAI_ROLLS_ONE SHOT_02.wav", 400_000)).toEqual([]);
    expect(classify("Indian Samples/14 Indian  Dholak  Bass/Tempo 110/4'4  Fills Triplet Samples/bassdholak110Fill 01.wav", 300_000)).toEqual([]);
    expect(classify("World Wav Sound Library/Slate Digital Omnivox Vocal Sample Pack/Phrases/Phrase 12.wav", 900_000)).toEqual(["vocal"]);
    expect(classify("DRUMS/Kicks/Top Kicks/huge.wav", 40_000_000)).toEqual([]);
  });

  it("kuthu tracks get parai on the toms; picks are recallable and never repeat a file", async () => {
    const { pickSamples } = await import("../library.js");
    const lib = [
      { path: "/s/DRUMS/Toms/Tom 1.wav", size: 1, cats: ["tom"] },
      { path: "/s/DRUMS/Toms/Tom 2.wav", size: 1, cats: ["tom"] },
      { path: "/s/Indian/EM_THAPPU_PARAI_GROUP_ONE SHOT_03.wav", size: 1, cats: ["parai"] },
      { path: "/s/Indian/DHGOEL_thavil_one_shot_05_snare.wav", size: 1, cats: ["thavil"] },
    ];
    const labels = ["low tom / perc", "high tom / perc"];
    const kuthuSet = Array.from({ length: 20 }, (_, i) => generateSet({ seed: `club-${i}`, mode: "bass" }))
      .find((s) => s.flavors?.main === "kuthu" || s.flavors?.switchTo === "kuthu")!;
    const plainSet = sets[0]!;
    const k = pickSamples(lib, labels, kuthuSet, "Drums");
    expect(k.map((p) => p.path)).toEqual([lib[2]!.path, lib[3]!.path]);
    const plain = pickSamples(lib, labels, plainSet, "Drums");
    expect(plain.every((p) => p.path.includes("/Toms/"))).toBe(true);
    expect(new Set(plain.map((p) => p.path)).size).toBe(2);
    expect(pickSamples(lib, labels, plainSet, "Drums")).toEqual(plain);
  });
});

describe("your MIDI packs", () => {
  // Format-0 MIDI: C minor triad then Ab major triad, one bar each, 480 ppq.
  const smf = (() => {
    const ev: number[] = [];
    const vlq = (n: number) => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
    const chord = (pitches: number[], len: number) => {
      pitches.forEach((p) => ev.push(0, 0x90, p, 100));
      pitches.forEach((p, i) => ev.push(...vlq(i === 0 ? len : 0), 0x80, p, 0));
    };
    ev.push(0, 0xff, 0x03, 4, 0x54, 0x65, 0x73, 0x74); // track name meta event, like every real pack has
    chord([60, 63, 67], 1920);
    chord([56, 60, 63], 1920);
    ev.push(0, 0xff, 0x2f, 0);
    const trk = [0x4d, 0x54, 0x72, 0x6b, 0, 0, (ev.length >> 8) & 0xff, ev.length & 0xff, ...ev];
    return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, ...trk]);
  })();

  it("reads chords from a MIDI file and the key from pack names", async () => {
    const { parseMidi } = await import("../midi.js");
    const { chordsFromNotes, keyFromPath } = await import("../midiBook.js");
    const notes = parseMidi(smf);
    expect(notes).toHaveLength(6);
    expect(notes[3]).toMatchObject({ pitch: 56, start: 4, duration: 4 });
    expect(chordsFromNotes(notes, 0)).toEqual([{ pcs: [0, 3, 7], bass: 0 }, { pcs: [8, 0, 3], bass: 8 }]);
    expect(keyFromPath("Unison/x/01 - C Major - A Minor/4 Progressions/1 Diatonic Triads/Minor Progressions/Minor Prog 03 (i-VI).mid")).toEqual({ tonic: 9, minor: true });
    expect(keyFromPath("SD_EDM_SamplePack/MIDI/Slate Digital EDM Signature Progressions/SD_EDM_49_124_Gm.mid")).toEqual({ tonic: 7, minor: true });
    expect(keyFromPath("Unison Essential MIDI Basslines/UNISON_Marmite (130 BPM - Em).mid")).toEqual({ tonic: 4, minor: true });
    expect(keyFromPath("Cymatics - Odyssey MIDI 38 - G# Min.mid")).toEqual({ tonic: 8, minor: true });
  });

  it("a borrowed progression lands in the run's key and scale, keeps its voicing, and recall stays exact", async () => {
    const { chordsFromNotes } = await import("../midiBook.js");
    const { parseMidi } = await import("../midi.js");
    const chords = chordsFromNotes(parseMidi(smf), 0);
    const book = { progressions: [{ id: "p1", name: "Test Prog (i-VI)", minor: true, chords }], basslines: [] };
    const params = { seed: "midi-1", mode: "banger" as const, key: { root: 2, mode: "Dorian" }, midiBook: book, picks: { progression: "p1" } };
    const set = generateSet(params);
    expect(set.fromMidi?.progression).toBe("Test Prog (i-VI)");
    expect(set.progression).toEqual([0, 5]); // i and the (Dorian-fitted) VI
    const scale = new Set(set.key.intervals.map((i) => (set.key.root + i) % 12));
    const borrowBars = new Set(set.cueMarkers.filter((m) => m.name.startsWith("BORROWED")).flatMap((m) => [0, 1, 2, 3].map((k) => m.bar + k)));
    for (const c of clipsFor(set, "chords")) for (const n of c.notes) {
      if (!borrowBars.has(c.startBar + Math.floor(n.startTime / BEATS_PER_BAR))) expect(scale.has(n.pitch % 12)).toBe(true);
    }
    expect(generateSet(params)).toEqual(set);
    // Without the book, the same seed is the same track as before.
    const { midiBook: _b, picks: _p, ...plain } = params;
    expect(generateSet(plain).fromMidi).toBeUndefined();
    expect(generateSet(plain).sections).toEqual(set.sections);
  });

  it("the judge's answer is checked, never trusted blindly", async () => {
    const { parseJudgeAnswer, buildJudgePrompt } = await import("../judge.js");
    const req = { set: sets[0]!, pads: [{ slot: "Kick · kick", candidates: ["a.wav", "b.wav"] }], progressions: [{ id: "p1", name: "Prog" }] };
    expect(parseJudgeAnswer('Sure! {"pads":{"Kick · kick":1},"progression":"p1","title":"Fountain Run!!","why":"one pack"}', req))
      .toEqual({ pads: { "Kick · kick": 1 }, progression: "p1", title: "Fountain Run", why: "one pack" });
    expect(parseJudgeAnswer('{"pads":{"Kick · kick":7,"Nope · x":0},"progression":"made-up"}', req)).toBeNull();
    expect(parseJudgeAnswer("no json here", req)).toBeNull();
    expect(buildJudgePrompt(req)).toContain("1: b.wav");
    const { judgeModelFor } = await import("../judge.js");
    expect(judgeModelFor("openai")).toBe("chat-latest");
    expect(judgeModelFor("openai", "claude-sonnet-5-5")).toBe("chat-latest"); // a Claude name never goes to OpenAI
    expect(judgeModelFor("openai", "gpt-6.2-sol")).toBe("gpt-6.2-sol");
    expect(judgeModelFor("anthropic", "gpt-6.2-sol")).toBe("claude-sonnet-5-5");
  });
});
