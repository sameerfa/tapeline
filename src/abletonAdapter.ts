import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DrumChain,
  DrumRack,
  Simpler,
  type AudioTrack,
  type Device,
  type ExtensionContext,
  type MidiClip,
  type MidiTrack,
  type NoteDescription,
  type Track,
} from "@ableton-extensions/sdk";
import { BEATS_PER_BAR, type GeneratedSet, type Note, type TrackSpec } from "./types.js";
import { placeholderFileName, renderPlaceholder, wavBytes } from "./placeholders.js";

type Ctx = ExtensionContext<"1.0.0">;
type AnyTrack = Track<"1.0.0">;
type Midi = MidiTrack<"1.0.0">;
type Audio = AudioTrack<"1.0.0">;
type Clip = MidiClip<"1.0.0">;

const beats = (bars: number): number => bars * BEATS_PER_BAR;

export type ApplyReport = {
  /** "Track: Device" entries Live refused to load. */
  failedDevices: string[];
  jamScene: boolean;
  trackOrder: "forward" | "reverse" | "unknown";
  /** Return tracks in the set (sends go to A = reverb, B = delay). */
  returns: number;
  /** Samples from your library that made it onto pads / Simplers. */
  samples: { track: string; label: string; path: string }[];
};

/** Per track name: pad label (or "vocal") -> sample path from your library. */
export type SamplePicks = Map<string, Map<string, string>>;

function toNoteDescriptions(notes: Note[]): NoteDescription[] {
  return notes.map((n) => ({
    pitch: n.pitch,
    startTime: n.startTime,
    duration: n.duration,
    velocity: n.velocity,
    ...(n.probability !== undefined ? { probability: n.probability } : {}),
    ...(n.velocityDeviation !== undefined ? { velocityDeviation: n.velocityDeviation } : {}),
  }));
}

/**
 * Builds the generated track in the current Live Set: tracks with native
 * devices, arrangement clips full of notes, a Session-view
 * JAM scene and locators. One progress dialog, one undo step.
 */
export async function applyToLive(context: Ctx, set: GeneratedSet, picks: SamplePicks = new Map()): Promise<ApplyReport> {
  const song = context.application.song;
  const report: ApplyReport = { failedDevices: [], jamScene: false, trackOrder: "unknown", returns: song.returnTracks.length, samples: [] };
  currentPicks = picks;

  await context.ui.withinProgressDialog(
    `Tapeline: ${set.summary.keyLabel}, ${set.bpm} BPM...`,
    { progress: 0 },
    async (update, signal) => {
      await update("Setting tempo...", 2);
      song.tempo = set.bpm;
      await context.withinTransaction(() => build(context, set, report, update, signal));
      if (!signal.aborted) await update("Done", 100);
    },
  );
  return report;
}

function indexOfTrack(context: Ctx, track: AnyTrack): number {
  return context.application.song.tracks.findIndex((t) => t.handle.id === track.handle.id);
}

/**
 * New tracks go "after the last selected track". Depending on whether Live
 * moves the selection to each new track, a batch can come out reversed, so we
 * probe with two throwaway tracks and create in whichever order ends correct.
 */
async function detectInsertOrder(context: Ctx): Promise<"forward" | "reverse"> {
  const song = context.application.song;
  try {
    const a = await song.createMidiTrack();
    const b = await song.createMidiTrack();
    const order = indexOfTrack(context, b) > indexOfTrack(context, a) ? "forward" : "reverse";
    await song.deleteTrack(b);
    await song.deleteTrack(a);
    return order;
  } catch (e) {
    console.error("[tapeline] insert-order probe failed", e);
    return "forward";
  }
}

async function createTracks(
  context: Ctx,
  specs: TrackSpec[],
  report: ApplyReport,
): Promise<Map<string, AnyTrack>> {
  const song = context.application.song;
  const order = await detectInsertOrder(context);
  report.trackOrder = order;
  const sequence = order === "forward" ? specs : [...specs].reverse();
  const byName = new Map<string, AnyTrack>();
  for (const spec of sequence) {
    const track: AnyTrack = spec.kind === "audio" ? await song.createAudioTrack() : await song.createMidiTrack();
    track.name = spec.name;
    byName.set(spec.name, track);
  }
  return byName;
}

let currentPicks: SamplePicks = new Map();

/** Loads your sample if one was picked, else the placeholder. Never throws. */
async function loadIntoSimpler(context: Ctx, simpler: Device<"1.0.0">, spec: TrackSpec, label: string, report: ApplyReport): Promise<void> {
  const picked = currentPicks.get(spec.name)?.get(label);
  const device = context.getObjectFromHandle(simpler.handle, Simpler);
  if (picked) {
    try {
      await device.replaceSample(picked);
      report.samples.push({ track: spec.name, label, path: picked });
      return;
    } catch (e) {
      console.error(`[tapeline] could not load ${picked}, using the placeholder`, e);
    }
  }
  if (label === "vocal") return; // no placeholder vocal: an empty Simpler is the drop zone
  try {
    await device.replaceSample(placeholderPath(context, label));
  } catch (e) {
    // An empty Simpler still works as a drop zone.
    console.error(`[tapeline] no placeholder for ${spec.name} ${label}`, e);
  }
}

/** Writes (once) the placeholder hit for a pad and returns its path. */
function placeholderPath(context: Ctx, label: string): string {
  const dir = join(context.environment.storageDirectory ?? context.environment.tempDirectory ?? tmpdir(), "placeholders");
  const path = join(dir, placeholderFileName(label));
  if (!existsSync(path)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, wavBytes(renderPlaceholder(label)));
  }
  return path;
}

/**
 * A Drum Rack with a Simpler on each pad the notes use. Each Simpler holds a
 * placeholder hit named after the pad ("snare", "closed hat"): the SDK can't
 * rename pads, but a pad shows its sample's name. Drag your sample onto a
 * pad and it replaces the placeholder. (Dropping a whole kit preset on the
 * track also works: the pads follow the standard layout.)
 */
async function buildDrumPads(context: Ctx, track: AnyTrack, spec: TrackSpec, report: ApplyReport): Promise<void> {
  const device = await track.insertDevice("Drum Rack", 0);
  const rack = context.getObjectFromHandle(device.handle, DrumRack);
  for (let i = 0; i < (spec.drumPads ?? []).length; i++) {
    const pad = (spec.drumPads ?? [])[i];
    if (!pad) continue;
    const inserted = await rack.insertChain(i);
    const chain = context.getObjectFromHandle(inserted.handle, DrumChain);
    chain.receivingNote = pad.note;
    const simpler = await chain.insertDevice("Simpler", 0);
    await loadIntoSimpler(context, simpler, spec, pad.label, report);
  }
}

async function loadDevices(context: Ctx, track: AnyTrack, spec: TrackSpec, report: ApplyReport): Promise<void> {
  // 1. Sound source: drum pads, or an instrument (none when you bring your own).
  let index = 0;
  if (spec.drumPads?.length) {
    try {
      await buildDrumPads(context, track, spec, report);
      index = 1;
    } catch (e) {
      report.failedDevices.push(`${spec.name}: Drum Rack pads`);
      console.error(`[tapeline] could not build the Drum Rack on ${spec.name}`, e);
    }
  } else if (spec.instrument) {
    try {
      const inst = await track.insertDevice(spec.instrument, 0);
      index = 1;
      if (spec.role === "chops") await loadIntoSimpler(context, inst, spec, "vocal", report);
    } catch (e) {
      report.failedDevices.push(`${spec.name}: ${spec.instrument}`);
      console.error(`[tapeline] could not load ${spec.instrument} on ${spec.name}`, e);
    }
  }
  // 2. Effects, always after the sound source and never tied to it, so
  //    swapping in Serum or Diva keeps them (and their automation jobs).
  for (const effect of spec.effects) {
    try {
      await track.insertDevice(effect, index);
      index++;
    } catch (e) {
      report.failedDevices.push(`${spec.name}: ${effect}`);
      console.error(`[tapeline] could not load ${effect} on ${spec.name}`, e);
    }
  }
  if (spec.sends) {
    // Shared space instead of a reverb on every track: send to the set's
    // return A (reverb) and B (delay).
    const sends = track.mixer.sends;
    for (let i = 0; i < spec.sends.length; i++) {
      const param = sends[i];
      const amount = spec.sends[i];
      if (!param || amount === undefined) continue;
      try {
        await param.setValue(param.min + amount * (param.max - param.min));
      } catch (e) {
        console.error(`[tapeline] could not set send ${i} on ${spec.name}`, e);
      }
    }
  }
  if (spec.pan !== undefined) {
    try {
      await track.mixer.panning.setValue(spec.pan);
    } catch (e) {
      console.error(`[tapeline] could not pan ${spec.name}`, e);
    }
  }
}

async function build(
  context: Ctx,
  set: GeneratedSet,
  report: ApplyReport,
  update: (text: string, progress?: number) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const song = context.application.song;

  // --- 1. Tracks + devices -------------------------------------------------
  await update("Creating tracks...", 5);
  const tracks = await createTracks(context, set.tracks, report);
  if (signal.aborted) return;

  await update("Loading instruments and effects...", 15);
  for (const spec of set.tracks) {
    const track = tracks.get(spec.name);
    if (track) await loadDevices(context, track, spec, report);
    if (signal.aborted) return;
  }

  // --- 2. Arrangement clips -------------------------------------------------
  const total = set.clips.length;
  let done = 0;
  const batchSize = 24;
  for (let i = 0; i < total; i += batchSize) {
    if (signal.aborted) return;
    await update(`Writing clips and notes (${done}/${total})...`, 30 + Math.round((done / total) * 50));
    const batch = set.clips.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (clip) => {
        const track = tracks.get(clip.trackName) as Midi | Audio | undefined;
        if (!track || !("createMidiClip" in track)) return;
        const c: Clip = await (track as Midi).createMidiClip(beats(clip.startBar), beats(clip.lengthBars));
        if (clip.name) c.name = clip.name;
        c.color = clip.color;
        if (clip.notes.length > 0) c.notes = toNoteDescriptions(clip.notes);
      }),
    );
    done += batch.length;
  }

  // --- 3. Session view JAM scene --------------------------------------------
  await update("Building the JAM scene...", 85);
  try {
    const scene = await song.createScene(-1);
    scene.name = set.jam.sceneName;
    const sceneIndex = song.scenes.findIndex((s) => s.handle.id === scene.handle.id);
    if (sceneIndex < 0) throw new Error("new scene not found in song.scenes");
    await Promise.all(
      set.jam.clips.map(async (jam) => {
        const track = tracks.get(jam.trackName);
        const slot = track?.clipSlots[sceneIndex];
        if (!slot) return;
        const c = await slot.createMidiClip(beats(jam.lengthBars));
        if (jam.name) c.name = jam.name;
        c.color = jam.color;
        c.looping = true;
        c.notes = toNoteDescriptions(jam.notes);
      }),
    );
    report.jamScene = true;
  } catch (e) {
    console.error("[tapeline] JAM scene failed", e);
  }

  // --- 4. Locators (sequential: cue points are keyed by time) ----------------
  await update("Marking sections...", 93);
  for (const marker of set.cueMarkers) {
    if (signal.aborted) return;
    const cue = await song.createCuePoint(beats(marker.bar));
    cue.name = marker.name;
  }
}
