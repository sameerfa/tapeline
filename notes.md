# SDK findings (Ableton Extensions SDK 1.0.0-beta.2)

These are the facts the implementation relies on, gathered from the SDK type
declarations in this repo (`../dist/index.d.mts`) and the official example
extensions. No SDK APIs were invented; anything uncertain is listed under
"Open items" with a TODO.

## Project shape

An extension is its own npm project that depends on `@ableton-extensions/sdk`
and (for packaging) `@ableton-extensions/cli`. Files:

- `manifest.json` - `{ name, author, version, entry, minimumApiVersion }`.
  `entry` points at the bundled output (`dist/extension.js`). This is the schema
  the official examples use. (Some blog posts show a `frontend`/`backend` +
  Python manifest - that is **not** this SDK and is not used here.)
- `build.ts` - esbuild bundles `src/extension.ts` into one standalone CJS file
  at `manifest.entry`. The Extension Host loads a single file and does **not**
  resolve `node_modules` at runtime, so everything must be bundled. The `.html`
  text loader lets us `import html from "./ui/interface.html"`.
- `tsconfig.json` - `nodenext` module resolution; relative imports use `.js`
  extensions.

## Entry point

```ts
export function activate(activation: ActivationContext) {
  const context = initialize(activation, "1.0.0");
  // register commands + context-menu actions
}
```

`activate` is called once when the extension loads.

## Commands and UI surface

- There is **no global menu**. Commands are surfaced via
  `context.ui.registerContextMenuAction(scope, title, commandId)` and run when
  the user right-clicks an object of that `scope`.
- Valid scopes: `AudioClip`, `AudioTrack`, `ClipSlot`, `DrumRack`, `MidiClip`,
  `MidiTrack`, `Sample`, `Scene`, `Simpler`, plus the selection scopes
  `ClipSlotSelection`, `AudioTrack.ArrangementSelection`,
  `MidiTrack.ArrangementSelection`.
- Tapeline registers on the **`MidiTrack`** and **`AudioTrack`** scopes with
  title "Tapeline: Generate 5am33r Track", so the action appears when
  right-clicking any track header. The command callback receives the track's
  `Handle` as its first arg (unused - we build a whole-set scaffold). There is no
  tempo/transport scope in the SDK.
- There is **no built-in parameter form**. `context.ui.showModalDialog(url, w, h)`
  loads an HTML page (we use a `data:` URL with the bundled `interface.html`).
  The page returns a result by posting
  `{ method: "close_and_send", params: [resultString] }`; that string is the
  resolved value. We round-trip params and the summary report this way.
- `context.ui.withinProgressDialog(text, { progress }, async (update, signal) => …)`
  shows progress and supports cancellation.

## Generation primitives used (v0.2.0)

- `song.tempo` (settable).
- `song.createMidiTrack()` / `song.createAudioTrack()`, which insert after the
  selected track. The adapter probes the insert order with two throwaway
  tracks (`song.deleteTrack`), then creates in the order that comes out right.
- `track.insertDevice(name, index)`: built-in Live devices only (no
  third-party plug-ins). Each call is wrapped in try/catch, and failures are
  reported in the summary.
- `track.mixer.panning.setValue(-1..1)`.
- `MidiTrack.createMidiClip(startBeats, durationBeats)`, then `clip.name`,
  `clip.color` and `clip.notes = NoteDescription[]`. `NoteDescription`
  supports `probability`, `velocityDeviation` and `releaseVelocity`;
  Tapeline uses the first two so loops change on every pass.
- `song.createScene(-1)` + `track.clipSlots[i].createMidiClip(lengthBeats)` +
  `clip.looping = true` for the Session-view JAM scene.
- `song.scaleMode`, `song.rootNote`, `song.scaleIntervals` and
  `song.scaleName` (root and intervals arrive as bigint in the raw module,
  so they're converted with `Number()`).
- `song.createCuePoint(timeBeats)` + `cuePoint.name`.
- `context.withinTransaction(fn)`, so a whole run is one undo step.

Not available in SDK 1.0.0-beta.0 or beta.2 (API 1.0.0 in both), so they're worked around:

- creating group tracks (only `track.groupTrack` can be read)
- writing automation envelopes
- setting the arrangement loop or time signature

Tapeline writes automation as text clips on two AUTOMATION lanes instead.

## Engine (v0.2.0)

- Pure and deterministic: `generateSet({ seed, liveScale? })`. The extension
  makes a fresh seed per run, so every run is a different track.
- `theory.ts`: modes (Dorian, Aeolian, Lydian and Mixolydian, no plain
  major), four-chord progressions with diminished chords filtered out,
  voice-leading by least movement, and a breakdown reharmonisation.
- `arrangementRecipes.ts`: five journeys. Section lengths are brute-forced so
  The Moment starts near 61.8% of the track.
- `moves.ts`: moves (at least one per 8 bars, one per 4 in grooves and
  peaks), structural hits (riser, silence gap, impact, false drop, tape
  stop), automation notes packed onto two non-overlapping lanes, and mix
  notes.
- `parts.ts`: note generators. Moves change the patterns per bar. Muting
  moves (kick drop, strip-down, false drop, silence gap) are cut out of the
  notes afterwards in `generator.ts`.

## Units

- Beats are quarter notes. Tapeline assumes **4/4**, so `beats = bars * 4`
  (`BEATS_PER_BAR = 4`). The SDK exposes no time-signature setter.

## Build / load / package workflow

1. `npm run build` -> typecheck + esbuild bundle to `dist/extension.js`.
2. **Load for development with `extensions-cli run`, not the `.ablx`.** With Live
   12.4.5 Suite Beta open and Developer Mode on, `npm run dev` runs
   `extensions-cli run . --live "<Live.app>"`. The CLI loads Live's
   `ExtensionHostNodeModule.node` and attaches the extension (by directory path)
   to the running Live over a local socket, streaming `console.log`/errors to the
   terminal. Verified working: host logs `[tapeline] activated …` and the
   track-header context-menu action appears.
3. `npm run package` -> `extensions-cli package` produces a `.ablx`. This is the
   **distribution** artifact (drag into Settings -> Extensions). Confirmed on
   2026-06-26 that dragging in an *unsigned dev* `.ablx` only registers it in the
   list - Live's host logs its greeting but never calls `activate()`, so no menu
   item appears. Use the `run` loop for dev; the `.ablx`/panel install path is for
   Ableton-signed builds.

### Gotcha: control-channel handshake timeout

`run` is a long-lived attach. Its bundled-node host
(`…/ExtensionHost/node -e require('…ExtensionHostNodeModule.node')…`) holds Live's
connection socket; only one host can attach at a time. If that process is left
**orphaned** (e.g. killing only the CLI wrapper, or an unclean `Ctrl+C`), it keeps
the socket even across a Live restart and later runs fail with
`Extension Host bring-up timed out (control channel handshake)` while Live's
`Log.txt` shows no `FlipMessageStreamSocket` connect. Clear stray hosts with
`npm run kill-host` (`pkill -f ExtensionHostNodeModule`) before re-running;
`npm run dev` does this in its `predev` step. If it still times out, fully quit
and relaunch Live, then run once.

## Open items (need a real Live run)

1. Track insert order: check the probe gets it right and the guide lanes end
   up on top.
2. `insertDevice` names: check every name in `TRACKS` loads (Meld and Hybrid
   Reverb are Suite-only; "Chorus-Ensemble" is the Live 12 name).
3. MIDI clip note times are assumed relative to the clip start.
4. `clip.color`: packed `0xRRGGBB`; still need to check it's read as RGB.
5. 4/4 is assumed (the SDK has no time-signature setter).
6. Performance: about 140 clips and about 10k notes per run.
