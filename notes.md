# SDK findings (Ableton Extensions SDK 1.0.0-beta.0)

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
  title "Tapeline: Generate Live Set Template", so the action appears when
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

## Generation primitives used

- `song.tempo` (settable) - sets BPM.
- `song.createMidiTrack()` - one MIDI track per template track. (Empty clips
  require MIDI tracks; audio clips need a file, and Tapeline never creates
  audio.)
- `MidiTrack.createMidiClip(startTimeBeats, durationBeats)` - arrangement clips.
- `clip.name`, `clip.color` (number), `clip.muted`, looping props.
- `song.createCuePoint(timeBeats)` + `cuePoint.name` - arrangement locators,
  used for section boundaries and mirrored transition markers.
- `context.withinTransaction(fn)` - groups mutations into one undo step. The
  callback is synchronous but may return a promise (e.g. `Promise.all([...])`)
  that is awaited outside.

## Intelligent arrangement layer

- Generation remains local and deterministic. The same params + seed choose the
  same arrangement recipe, track roster, surprise events, section order, and clip
  density.
- `arrangementRecipes.ts` defines reusable recipes such as Slow Burn, False
  Drop, Late Bass Arrival, Club Tool, and Breakdown Heavy. Recipes bias density
  caps, bass-entry timing, transition wording, preferred roles, and surprise
  types.
- The generator selects a subset of musical tracks per run while always keeping
  the `TRANSITION TIMER` and `SCENE NOTES` lanes. It also preserves genre
  invariants such as 5am33r keeping bass out of the opening section.
- Surprise events are represented as timer events and cue markers, so they are
  visible in the Arrangement without needing new Live APIs.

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

## Open items / TODO (verify against the downloaded SDK and a live Live build)

1. **Packaging CLI**: RESOLVED. `@ableton-extensions/cli` is wired as a dev
   dependency from the vendored tarball
   (`file:../ableton-extensions-cli-1.0.0-beta.0.tgz`). `npm run package`
   produces `tapeline-<version>.ablx` (verified: contains `manifest.json`
   + `dist/extension.js`). `extensions-cli run` is also available for the
   Extension Host dev loop. The tarball still comes from the Ableton/Centercode
   SDK download and is not on the public npm registry.
2. **`clip.color` encoding**: typed as `number`. We pass packed `0xRRGGBB`
   integers (see `ROLE_COLOR` in `generator.ts`). Verify in Live whether the
   value is interpreted as packed RGB or a palette index, and adjust the palette
   if needed.
3. **Track scope handle**: docs state object scopes deliver the object's handle
   as the first command arg. `activate()` and both `registerContextMenuAction`
   calls (MidiTrack + AudioTrack) are verified to run without error via the
   `extensions-cli run` loop; still confirm in-Live that the menu item shows on a
   track-header right-click and that whole-set generation from it is the desired
   UX (Tapeline ignores which track).
4. **4/4 assumption**: no signature setter exists; confirm acceptable for target
   sets, or document that users on other meters should adjust.
5. **Large durations**: long explicit durations at high BPM yield hundreds of bars / clips. This
   is correct but heavy; confirm performance is acceptable in Live.
