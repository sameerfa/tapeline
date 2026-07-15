# Tapeline

Tapeline is an [Ableton Extension](https://ableton.github.io/extensions-sdk)
that generates a **performance-template scaffold** for an electronic live set.
It runs once, builds structure in your Live Set, and stops. It does **not**
generate or process audio, and it does **not** monitor transport or playback.

For a chosen genre it creates, in the **Arrangement view**:

- One MIDI track per template role (drums, bass, chords, texture, etc.), plus a
  dedicated **TRANSITION TIMER** lane and a **SCENE NOTES** lane.
- Phrase-aligned **sections** laid out on the timeline, each with empty, named,
  color-coded guide clips like `01 SKY TEXTURE - 16 bars`.
- A seeded **arrangement recipe** such as Slow Burn, False Drop, Late Bass
  Arrival, Club Tool, or Breakdown Heavy, which shapes the density curve, track
  roster, and surprise cues for that run.
- Short **timer clips** on the TRANSITION TIMER lane such as
  `BAR 09: add small element`, `BAR 13: prepare transition (filter)`,
  `BAR 16: launch next scene`.
- **Cue-point locators** at every section boundary and transition marker.
- A **summary report** dialog after generation.

## Genre presets

- Ambient UKG (128 BPM, 124-132)
- Deep House (122 BPM, 118-124)
- Ambient House (116 BPM, 108-124)
- Breakbeat (132 BPM, 126-140)
- 5am33r Mode (128 BPM, 118-132) - clear blue sky, parks, fountains, a familiar
  city walk; bass arrives late, beauty before impact.

Parameters (collected in a dialog before running): genre, optional duration in
seconds (blank randomizes a non-integer value over 60 seconds and no more than
300), BPM (defaulted per genre, clamped to its range), phrase length (8/16/32
bars), energy curve, randomness (0-100), and an optional seed.

Generation is **deterministic**: the same parameters and seed always produce the
same template. When duration is left blank, the seeded generator also chooses an
exact seconds value. Randomness varies the arrangement recipe, selected track
roster, section lengths, optional elements, compatible middle-section order,
transition wording, surprise events, and guide-clip density. It never changes BPM
(outside range), phrase boundaries, required guide lanes, or transition-safety
timing.

## Intelligent arrangements

Tapeline plans an arrangement before creating clips. The planner chooses a
recipe, then uses that recipe to vary the track roster, density caps, bass-entry
timing, and surprise events.

Recipes include:

- Slow Burn - gradual layer-by-layer build.
- Two Peak Journey - two energetic crests with a reset between them.
- False Drop - build toward impact, strip down, then return.
- Late Bass Arrival - beauty and motion first, low-end payoff later.
- Ambient Drift - low-density texture-led movement.
- Club Tool - DJ-friendly groove sections and exits.
- Breakdown Heavy - multiple breathers before the main return.

The selected recipe and track roster are shown in the summary report after
generation. Surprise cues can include false drops, sudden mutes, texture-only
bridges, withheld bass, and hook reprises.

## Requirements

- **Ableton Live 12.4.5 Suite Beta** or later (Extensions are Suite-only and
  beta-only). Enable **Developer Mode** in Settings -> Extensions.
- **Node.js >= 24** (the SDK targets v24 LTS).
- The **Ableton Extensions SDK** (this repo provides `@ableton-extensions/sdk`
  via `file:..`).
- For packaging: **`@ableton-extensions/cli`** (`extensions-cli`), included with
  the SDK download from Ableton/Centercode. See "Packaging" below.

## Install (development)

```bash
cd tapeline
npm install
```

This links the local SDK (`@ableton-extensions/sdk` -> repo root) and installs
the build/test toolchain (esbuild, tsx, typescript, vitest).

## Build

```bash
npm run build:dev   # typecheck + bundle to dist/extension.js (with sourcemap)
npm run build       # production bundle (minified, no sourcemap)
```

The Extension Host loads a single standalone file, so everything (including the
parameter dialog HTML) is bundled into `dist/extension.js` by esbuild.

## Test

```bash
npm test
```

Covers the pure generator (no Live required): deterministic seeded generation,
phrase alignment of every section and clip, BPM staying within each genre range,
transition-timer events never exceeding their section length, and 5am33r Mode
keeping bass out of the opening section.

## Load into Live (development loop)

During development you load the extension with the CLI's `run` command, **not**
by dragging in a `.ablx`. `run` loads Live's `ExtensionHostNodeModule.node`,
attaches your extension to a **running** Live instance over a local socket, and
streams the extension's `console.log`/errors straight to your terminal.

1. Launch Live (**12.4.5 Suite Beta** or later) and enable **Developer Mode**
   under **Settings -> Extensions**.
2. With Live open, from this folder run:

```bash
npm run dev
```

This builds `dist/extension.js`, kills any stray host process (see the gotcha
below), then runs:

```bash
extensions-cli run . --live "/Applications/Ableton Live 12 Beta.app"
```

Override the app path with `ABLETON_LIVE_APP=/path/to/Live.app npm run dev` if
your Live lives elsewhere.

3. Wait for the line `[tapeline] activated. Tempo … bpm, … tracks.` That
   confirms `activate()` ran and the context-menu action is registered.
4. **Leave that terminal running.** `run` is a long-lived attach - quitting it
   detaches the extension.
5. Right-click any **track header** (MIDI or Audio track) and choose
   **"Tapeline: Generate Live Set Template"**.
6. In the dialog, pick a genre and parameters (e.g. 5am33r Mode, blank/random
   duration or `240` seconds, 128 BPM, 16-bar phrases, wave energy, randomness
   35) and click **Generate**.
   Tapeline builds the tracks, sections, guide clips, timer clips, and
   locators in the Arrangement, then shows a summary report. The whole
   generation is a single undo step.

### Gotcha: "Extension Host bring-up timed out (control channel handshake)"

`run` spawns a bundled-node host that holds Live's connection socket. If it is
killed unconfirmed (or you `Ctrl+C` it uncleanly), an **orphaned** host process
can keep holding that socket - even across a Live restart - so every subsequent
`run` times out on the handshake. Only one host can be attached at a time.

Fix it by clearing stray hosts before re-running:

```bash
npm run kill-host        # pkill -f ExtensionHostNodeModule
```

`npm run dev` does this automatically via its `predev` step. If a `run` still
times out after clearing hosts, fully quit and relaunch Live (repeated failed
handshakes can leave Live's listener half-open) and run once.

## Package and distribute

```bash
npm run package     # build + extensions-cli package -> tapeline-<version>.ablx
```

This uses `@ableton-extensions/cli`, wired as a dev dependency from the vendored
tarball (`file:../ableton-extensions-cli-1.0.0-beta.0.tgz`). The tarball comes
from the Ableton/Centercode SDK download and is not on the public npm registry.
The command emits `tapeline-0.1.0.ablx` containing `manifest.json` and the
bundled `dist/extension.js`.

The `.ablx` is the **distribution** artifact: it installs via **Settings ->
Extensions** (drag it into the panel), which is the path intended for
Ableton-signed builds. For local iteration on an unsigned build, use the
`npm run dev` loop above - dragging in the `.ablx` registers it in the list but
does not load/run an unsigned dev extension, so the menu action will not appear.

## Project layout

```
tapeline/
  manifest.json          # extension manifest
  build.ts               # esbuild bundler
  src/
    extension.ts         # activate(): command + Track context-menu, dialog flow
    abletonAdapter.ts    # applyToLive(): SDK calls (tracks, clips, locators)
    generator.ts         # pure generateSet(): the structure engine
    templates.ts         # the 5 genre presets
    random.ts            # seeded PRNG (xmur3 + mulberry32)
    types.ts             # shared data model
    ui/interface.html    # parameter dialog (Live-themed)
    __tests__/generator.test.ts
  notes.md               # SDK findings + open items
```

See `notes.md` for SDK details and items to verify against a live Live build.
