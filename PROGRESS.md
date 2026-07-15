# Tapeline - Progress / Resume Notes

Last updated: 2026-06-26

This document captures everything done so far so work can be resumed later.

## What Tapeline is

An **Ableton Extension** (built on the official Ableton Extensions SDK
`1.0.0-beta.0`) that generates a **performance-template scaffold** for an
electronic live set in the **Arrangement view**. It runs once, creates
structure, and stops. It does **not** generate/process audio and does **not**
monitor transport or playback.

For a chosen genre it creates:
- One MIDI track per template role, plus a `TRANSITION TIMER` lane and a
  `SCENE NOTES` lane.
- Phrase-aligned sections on the timeline, each with empty, named, color-coded
  guide clips (e.g. `01 SKY TEXTURE - 16 bars`).
- Short timer clips on the `TRANSITION TIMER` lane (e.g. `BAR 09: add small
  element`, `BAR 13: prepare transition (filter)`, `BAR 16: launch next scene`).
- Cue-point locators at every section boundary and transition marker.
- A summary report dialog after generation.

Generation is **deterministic** (same params + seed = same output).

## Current status: COMPLETE and packaged

All planned work is done. The extension builds, passes tests, and packages into
a `.ablx`. Remaining items require a live Ableton Live build to verify (see
"Open items").

| Area | Status |
|------|--------|
| Project scaffold (manifest, build, tsconfig) | Done |
| Pure data model (`types.ts`) | Done |
| 5 genre templates (`templates.ts`) | Done |
| Seeded RNG (`random.ts`) | Done |
| Pure generator (`generator.ts`) | Done |
| Ableton adapter (`abletonAdapter.ts`) | Done |
| Parameter dialog (`ui/interface.html`) | Done |
| Entry point + summary (`extension.ts`) | Done |
| Tests (`__tests__/generator.test.ts`) | Done - 108/108 passing |
| Docs (`README.md`, `notes.md`) | Done |
| Packaging CLI wired + `.ablx` produced | Done |

## Repository context (important)

- The workspace root `/Users/sameeraman/Dev/GitHub/ableton-extensions` **is the
  SDK package itself** (`@ableton-extensions/sdk`), with its built `dist/`.
- The extension lives in the **`tapeline/`** subfolder as its own npm
  project, depending on the SDK via `"@ableton-extensions/sdk": "file:.."`.
- The packaging CLI tarball was added by the user at repo root:
  `ableton-extensions-cli-1.0.0-beta.0.tgz`, wired into `tapeline` as
  `"@ableton-extensions/cli": "file:../ableton-extensions-cli-1.0.0-beta.0.tgz"`.

### Shell gotcha when resuming
The `working_directory` parameter was unreliable in this environment; the shell
defaulted to the repo root. **Always `cd tapeline` explicitly** in commands.
Also, `tsx` (used by `build.ts`) needs to open an IPC pipe, which the sandbox
blocks - run build/package commands with full permissions (outside the sandbox).

## File map

```
tapeline/
  manifest.json                 # { name, author, version, entry, minimumApiVersion }
  build.ts                      # esbuild -> dist/extension.js (CJS, bundled, .html text loader)
  package.json                  # scripts + deps (SDK + CLI via file: tarballs)
  tsconfig.json                 # nodenext, strict; relative imports use .js
  src/
    html.d.ts                   # declare module "*.html"
    types.ts                    # GenreTemplate/TrackTemplate/SectionRule/TransitionRule + params + GeneratedSet
    templates.ts                # 5 presets + GENRE_LIST + getTemplate()
    random.ts                   # SeededRandom (xmur3 + mulberry32): nextInt/pick/shuffle/chance
    arrangementRecipes.ts       # seeded arrangement recipes + track roster planner
    generator.ts                # generateSet(): the pure structure engine
    abletonAdapter.ts           # applyToLive(): SDK calls (tempo, tracks, clips, timers, locators)
    extension.ts                # activate(): Track context-menu command, dialog -> generate -> apply -> summary
    ui/interface.html           # Live-themed parameter form
    __tests__/generator.test.ts # vitest, pure core only
  notes.md                      # SDK findings + open items
  README.md                     # install/build/run/package workflow
  PROGRESS.md                   # this file
  dist/extension.js             # built bundle (gitignored)
  tapeline-0.1.0.ablx           # packaged extension (gitignored)
```

## Key SDK facts the implementation relies on (no invented APIs)

- Entry: `export function activate(activation: ActivationContext)` ->
  `const context = initialize(activation, "1.0.0")`.
- No global menu: `context.ui.registerContextMenuAction(scope, title, commandId)`.
  Tapeline uses the **`MidiTrack`** + **`AudioTrack`** scopes (right-click a
  track header); the command receives the track handle (unused - it builds a
  whole-set scaffold). There is no tempo/transport scope in the SDK.
- No native form: `context.ui.showModalDialog(dataUrl, w, h)` loads an HTML page
  that posts `{ method: "close_and_send", params: [resultString] }`. Used for
  both the parameter form and the summary report.
- Progress/cancel: `context.ui.withinProgressDialog(text, { progress }, cb)`.
- Generation primitives: `song.tempo`; `song.createMidiTrack()`;
  `MidiTrack.createMidiClip(startBeats, durationBeats)`; `clip.name`,
  `clip.color` (number); `song.createCuePoint(timeBeats)` + `cuePoint.name`;
  `context.withinTransaction(fn)` (sync callback may return a promise awaited
  outside; groups into one undo step).
- Units: assume **4/4**, `beats = bars * 4` (`BEATS_PER_BAR = 4`). No
  time-signature setter exists.
- Empty clips need MIDI tracks (audio clips require a file), so every generated
  track is a MIDI track.

## Genre presets (in `templates.ts`)

| id | name | default BPM | range | default energy |
|----|------|-------------|-------|----------------|
| `ambient-ukg` | Ambient UKG | 128 | 124-132 | wave |
| `deep-house` | Deep House | 122 | 118-124 | slow-build |
| `ambient-house` | Ambient House | 116 | 108-124 | ambient-drift |
| `breakbeat` | Breakbeat | 132 | 126-140 | drop-focused |
| `5am33r` | 5am33r Mode | 128 | 118-132 | wave |

Ambient UKG and 5am33r are encoded exactly per the brief (5am33r: Sky Texture ->
... -> Walk Home Outro, bass enters late, never overcrowd the open). Each preset
includes the `TRANSITION TIMER` + `SCENE NOTES` lanes.

## Generator behavior (`generateSet(params)`)

- Clamps BPM into the genre range (never outside).
- Chooses a seeded arrangement recipe (e.g. Slow Burn, False Drop, Late Bass
  Arrival, Club Tool) that drives density caps, bass timing, transition wording,
  roster preferences, and surprise events.
- Selects a seeded subset of musical tracks per run while always preserving
  `TRANSITION TIMER` + `SCENE NOTES` and required genre role invariants.
- Target total bars from seconds: explicit input is used as-is; blank input
  randomizes a non-integer value over 60 seconds and no more than 300, then floors
  to the nearest phrase length.
- Section bounds normalized to phrase multiples; intro/outro pinned; compatible
  middle sections optionally reordered by seed; lengths grown/repeated to hit
  the exact target while staying phrase-aligned.
- Per section: one guide clip per participating track (required roles always;
  extras gated by randomness/density), colored by role.
- `5am33r` rule enforced: bass excluded from the opening section.
- Transition events from `transitionRules` (offset-from-end), guaranteed within
  the section (never exceed its length); the "prepare transition" wording is
  varied among filter/wash/mute/riser/texture swap.
- Randomness (0-100) varies: blank duration seconds, arrangement recipe, track
  roster, section lengths, optional elements, order of compatible middle
  sections, transition wording, guide-clip density, and surprise events. It never
  changes BPM range, phrase boundaries, required guide lanes, or transition
  safety.

## Commands cheat sheet (run from `tapeline/`)

```bash
cd tapeline

npm install                 # links SDK + CLI from file: tarballs

# Use the project-local binaries (npx may pick up the repo-root TS 6.0.3):
./node_modules/.bin/tsc --noEmit          # typecheck (TS 5.9.3)
./node_modules/.bin/vitest run            # tests (87 passing)

# Build/package need full permissions (tsx opens an IPC pipe blocked by sandbox):
npm run build:dev           # typecheck + dev bundle (sourcemap)
npm run build               # production bundle (minified)
npm run package             # build + extensions-cli package -> tapeline-0.1.0.ablx

# Dev loop (Live must be open in Developer Mode):
npm run dev                 # predev kills stray hosts, builds, then extensions-cli run --live
npm run kill-host           # pkill -f ExtensionHostNodeModule (clear orphaned hosts)
```

Verified package contents: `manifest.json` + `dist/extension.js`.

## Load + run in Live (VERIFIED working method)

Loading is done with the CLI `run` dev loop, **not** by dragging in the `.ablx`.
Confirmed by logs on 2026-06-26: dragging the `.ablx` into Settings -> Extensions
registers it in the list but the Extension Host only logs its greeting and never
runs `activate()` (no menu item). `extensions-cli run` attaches the extension to
a running Live over a socket and `activate()` runs - verified by the host log
line `[tapeline] activated. Tempo 120 bpm, 4 tracks.`

1. Live **12.4.5 Suite Beta** (Extensions are Suite-only, beta-only), Node >= 24.
2. Settings -> Extensions, enable **Developer Mode**.
3. With Live open, from `tapeline/` run `npm run dev` (override the app path
   with `ABLETON_LIVE_APP=/path/to/Live.app` if needed).
4. Wait for `[tapeline] activated …`, then **leave the terminal running**
   (it is a long-lived attach; quitting it detaches the extension).
5. Right-click any **track header** -> "Tapeline: Generate Live Set Template".
6. Pick params (e.g. 5am33r Mode, blank/random duration or `240` seconds, 128
   BPM, 16-bar phrases, wave, randomness 35) -> Generate. A summary report appears; the whole thing is one
   undo step.

### Gotcha: handshake timeout

`run` spawns a bundled-node host (`…/ExtensionHost/node -e require('…Extension
HostNodeModule.node')…`) that holds Live's connection socket. Killing only the
CLI wrapper leaves that host **orphaned**; it keeps the socket even across a Live
restart, so later runs fail with `Extension Host bring-up timed out (control
channel handshake)` and Live's `Log.txt` shows no `FlipMessageStreamSocket`
connect. Clear it with `npm run kill-host` (or `pkill -f ExtensionHostNodeModule`)
before re-running; `npm run dev` does this automatically. If it still times out,
fully quit and relaunch Live, then run once.

The `.ablx` from `npm run package` remains the distribution artifact (for
Ableton-signed installs), not the dev load path.

## Open items to verify (need a live Live build) - see `notes.md`

1. `clip.color`: passed as packed `0xRRGGBB`; confirm Live treats it as RGB vs
   palette index, adjust `ROLE_COLOR` in `generator.ts` if needed.
2. Confirm the `MidiTrack`/`AudioTrack` scopes deliver the track handle and that
   whole-set generation from a track right-click is the desired UX.
3. Confirm the 4/4 assumption is acceptable (no signature setter in the API).
4. Large explicit durations at high BPM can create hundreds of clips - confirm
   performance in Live is acceptable.

## Possible next steps / ideas

- Add a Session-view mode (scenes + clip slots) as an alternative to Arrangement.
- Make role -> color palette configurable; verify encoding in Live.
- Optionally write seed metadata into a clip/locator for recall.
- Add a "dry run" that shows the summary before applying.
- Trim/limit total clip count for very long durations.
