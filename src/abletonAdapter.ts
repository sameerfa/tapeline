import {
  type ExtensionContext,
  type MidiTrack,
  type MidiClip,
} from "@ableton-extensions/sdk";
import {
  type GeneratedSet,
  TRANSITION_TIMER_TRACK,
  BEATS_PER_BAR,
} from "./types.js";

type Ctx = ExtensionContext<"1.0.0">;
type Track = MidiTrack<"1.0.0">;
type Clip = MidiClip<"1.0.0">;

const bars = (n: number): number => n * BEATS_PER_BAR;

/**
 * Applies a generated template to the current Live Set.
 *
 * Everything is created in the Arrangement view: one MIDI track per template
 * track, empty named/colored guide clips per section, short timer clips on the
 * TRANSITION TIMER lane, and cue-point locators. The work runs inside a single
 * progress dialog and a single undo transaction so the whole generation is one
 * user-facing undo step.
 *
 * Only generates structure - never any audio.
 */
export async function applyToLive(context: Ctx, set: GeneratedSet): Promise<void> {
  const song = context.application.song;

  await context.ui.withinProgressDialog(
    `Tapeline: generating "${set.summary.genreName}"...`,
    { progress: 0 },
    async (update, signal) => {
      await update("Setting tempo...", 2);
      song.tempo = set.bpm;

      // The track/clip/locator creation is grouped into one undo step. The
      // callback returns a promise; the transaction stays open until it
      // settles (see SDK withinTransaction docs).
      await context.withinTransaction(() => build(context, set, update, signal));

      if (!signal.aborted) {
        await update("Done", 100);
      }
    },
  );
}

async function build(
  context: Ctx,
  set: GeneratedSet,
  update: (text: string, progress?: number) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const song = context.application.song;

  // --- 1. Tracks ------------------------------------------------------------
  await update("Creating tracks...", 8);
  const created = await Promise.all(set.tracks.map(() => song.createMidiTrack()));
  if (signal.aborted) return;

  const trackByName = new Map<string, Track>();
  created.forEach((track, i) => {
    const spec = set.tracks[i];
    if (!spec) return;
    track.name = spec.name;
    trackByName.set(spec.name, track);
  });

  // --- 2. Guide clips (one per participating track, per section) ------------
  await update("Placing guide clips...", 30);
  const clipJobs: Promise<unknown>[] = [];
  for (const clip of set.clips) {
    const track = trackByName.get(clip.trackName);
    if (!track) continue;
    clipJobs.push(
      track
        .createMidiClip(bars(clip.startBar), bars(clip.lengthBars))
        .then((c: Clip) => {
          c.name = clip.name;
          c.color = clip.color;
        }),
    );
  }
  await Promise.all(clipJobs);
  if (signal.aborted) return;

  // --- 3. Transition timer clips -------------------------------------------
  await update("Adding transition timers...", 65);
  const timerTrack = trackByName.get(TRANSITION_TIMER_TRACK);
  if (timerTrack) {
    // One short (1-bar) clip per timer event, named with the instruction.
    const timerJobs = set.timerEvents.map((event) =>
      timerTrack
        .createMidiClip(bars(event.bar), bars(1))
        .then((c: Clip) => {
          c.name = event.instruction;
          c.color = 0xff3b30;
        }),
    );
    await Promise.all(timerJobs);
  }
  if (signal.aborted) return;

  // --- 4. Cue-point locators -----------------------------------------------
  await update("Marking sections...", 85);
  // Created sequentially: cue points are keyed by time and creating many at
  // once can race on ordering.
  for (const marker of set.cueMarkers) {
    if (signal.aborted) return;
    const cue = await song.createCuePoint(bars(marker.bar));
    cue.name = marker.name;
  }
}
