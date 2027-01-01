# Tapeline - Progress / Resume Notes

Last updated: 2026-12-08

## v0.7.0 (2027-01-01): MIDI packs + LLM judge

- `midi.ts`: small SMF reader. `midiBook.ts`: progressions (key from pack
  folder/file names, chords = notes starting together), bass grooves (2
  bars), fitted to the run's key: roots -> degrees, voicings snapped to the
  scale. Generator takes `midiBook` + `picks.progression`; own dice
  (`seed:midi`), so the rest of the seed is untouched.
- Drive scan finds 253 progressions and 12 basslines; 44 of 60 runs use a
  progression, 26 a bassline. Bass mode keeps its club bass.
- `judge.ts`: one Messages API call (default model claude-sonnet-5-5), JSON
  answer validated (out-of-range picks dropped). Picks cached per seed in
  `storageDirectory/judge/`. Menu: Tapeline: Open Settings.
- Not yet tested against the live API (no key here, no internet in the
  test VM). The offline path is tested: it falls back to the rules.

## v0.6.0 (2027-01-01): your sample library

- `library.ts` (pure): `classify()` sorts files into pad categories by path
  (one-shots only for drum pads; loops, fills and rolls stay off), and
  `pickSamples()` picks per run, weighted by mode taste and the curated
  DRUMS folder, seeded by set seed + track + pad.
- `sampleScan.ts`: walks the library, stats only name-matched files, caches
  the index for 7 days. On /Volumes/5am33r/Samples: 19,448 usable files,
  ~9 s first scan, 0.03 s cached.
- Dialog: "Drum and FX sounds" (library / placeholders), remembered.
- Vocal Chops Simpler gets a vocal phrase (phrases/hooks weighted up).
- Verify in Live: replaceSample from /Volumes works, and pads show the
  sample name.

## v0.5.1 (2026-12-30): named drum pads

- The SDK has no setter for chain or device names (checked down to the
  native bridge: only tracks, clips, scenes, cue points and take lanes).
  So each pad's Simpler gets a synthesised placeholder hit named after the
  pad (`placeholders.ts`, written once to `storageDirectory/placeholders/`),
  loaded with `Simpler.replaceSample`.
- Verify in Live: does the pad show the sample name after replaceSample, or
  still "Simpler"? Either way the Simpler shows the file name.

## v0.5.0 (2026-12-30): Bass mode (grime, wave, kuthu)

- New mode `bass`: song form (`SONG_FORMS`, `layoutSong`) with verse/pre-hook/
  hook/switch-up/DJ intro+outro blueprints; layout keeps sections on 8-bar
  lines, first drop on a 32-bar line, other drops on 16s, total a multiple of 16.
- `club.ts`: per-flavour kick/drums/hats/bass/chops (grime, wave, kuthu parai
  triplets), Camelot key for the DJ notes.
- Moves: `build-roll`, `chant-gap` (last 2 beats of hook bar 8), `bass-switch`
  (Hook 2 VIP). Hooks are locked: tune-changing moves are skipped, every hook
  part uses fixed dice, borrowed chords stay out of hooks and DJ sections.
- Downbeat notes never get humanised into the previous bar (all modes).
- Cue sheet: "For DJs" box, vocal step with verse and hook bars.
- Verify in Live: kuthu triplets against your drum samples, 808 slides need
  glide on in the synth.

## v0.4.4 (2026-12-21): drop zones + your own synths

- Tracks are now sound source + effects: `drumPads` (a Drum Rack with an
  empty Simpler per used pad, via `insertChain` + `DrumChain.receivingNote`),
  or `instrument`, then `effects`.
- New dialog option, remembered in `storageDirectory/settings.json`: "Leave
  synth tracks empty: I'll load mine". Notes, effects, sends and automation
  are identical either way (a test checks it).
- The cue sheet's "Set up your sounds, step by step" says per track where to
  drag what, and which bars each audio track covers.
- The Drums perc pool no longer uses the shaker (that pad lives on Hats).
- Verify in Live: Drum Rack chains get their receiving notes, and empty
  Simplers accept a dragged sample.

## v0.4.3 (2026-12-21): SDK 1.0.0-beta.2

- Moved to SDK and CLI 1.0.0-beta.2, vendored in `vendor/` per Ableton's
  `UPGRADE.md`. Tapeline no longer depends on the repo root (`file:..`).
- beta.2 is a bug-fix release (Clip.color type, manifest validation, Node
  24.14.1). It still has API 1.0.0 only: no scale setters, no group tracks, no
  automation. Live 12.4.15b1 added clip scale properties to the Max for Live
  API, so watch future SDK drops for them.
- Audit: 0 vulnerabilities. Pins are now postcss, nanoid, source-map-js and
  minimatch (the new CLI pulls archiver 8 → readdir-glob 3 → minimatch 10).
- The `.npmrc` (legacy-peer-deps) is still needed: npm's resolver crashes
  without it even with the vendored packages.

## v0.4.2 (2026-12-21): clean Arrangement

- Removed the 5 guide lanes (SECTIONS, MOVES, AUTOMATION x2, MIX NOTES): the
  cue sheet replaces them. Mix notes now travel in `set.mixNotes`.
- Plain track names (Kick, Drums, Hats, Bass, Acid, Chords, Pad, Lead, Arp,
  FX, Vocal Chops, Field Recording, Vocal). Music and JAM clips are unnamed
  (locators mark the sections); FX clips keep their event names.
- Scale: the SDK has no setter for the song or clip scale. When the track's
  key differs from Live's, the summary and the cue sheet's first step say
  which scale to set.

## v0.4.1 (2026-12-21): cue sheet

- The guide lanes were hard to read (text crammed into 1-bar clip names), so
  `src/cueSheet.ts` builds a readable HTML cue sheet per run. The extension
  writes it to `environment.storageDirectory/cue-sheets/<seed>.html` and
  opens it with `open` / `start` / `xdg-open` (dialogs are modal and block
  Live).
- New menu item: "Tapeline: Cue Sheet Only (no tracks)" recalls a sheet by
  seed without touching the set.
- Added `@types/node` (dev): run `npm install` once.
- Verify in Live: the browser actually opens from the Extension Host. If it
  doesn't, the path is shown in the summary.

## v0.4.0 (2026-12-09): Calm and Banger modes

- `src/modes.ts` has two profiles that tilt every per-run choice: tempo,
  journey, band odds, intensity, kick/bass/chord styles, swing, move pace,
  and liberties (bass entry, kick under builds, four on the floor, silence
  before drops, intro/outro).
- New `VOX · Vocal Chops` MIDI track with a Simpler. Notes trigger slices
  from C1. Banger writes rhythmic chop "words" with stutters (the new move
  `chop-stutter`); Calm writes long held vocal pads.
- Banger adds 16th shakers inside the grooves (the hip-shaking layer).
- The dialog has a Mode select (Surprise me / Calm / Banger), and the summary
  title shows the mode.
- Moves can repeat when they're the only option (this fixed 20+ bar dead
  stretches in quiet sections).
- Verify in Live: Simpler loads empty, and Slice mode maps the first slice to
  C1.

## v0.3.0 (2026-12-09): "sounds like stock music" + "it's the same every time"

- **Same every time.** Seeds came only from `Math.random()`, which the
  Extension Host appears to replay from the same starting point on each
  launch. Seeds now mix the clock, `crypto.getRandomValues` and a run counter
  (`src/seed.ts`). A test proves seeds differ even when `Math.random` is stuck.
- **Same stuff even across seeds.** Patterns were fixed templates. Kick, clap,
  ghost, hat, perc, bass and keys patterns are now generated per seed.
  Instruments rotate, section names/moods vary, and the form varies
  (park-walk can drop, fountains can become "Bridge Crossing").
- **Stock sound.** Added:
  - polymeter (acid 11-16 steps, perc 5-9, air 3/5/7)
  - per-instrument lateness and jitter, plus a 7-bar velocity swell
  - cluster and quartal voicings
  - chord anticipation
  - tonic pedals
  - one borrowed chord before The Moment
  - rule-based hooks
  - 12/20/28-bar sections, and off-grid moves
- **Dialog**: Key, Scale and BPM (Auto = Live's scale, otherwise random),
  plus Seed.
- **"Must not feel algorithmic".** Replaced random jitter and random
  note-dropping with per-player habits (consistent push/drag/accents per 16th),
  dynamics that follow the phrase, and written variations decided per position
  in the phrase. Moves now run every 8 bars instead of every 4, a new groove
  sits for its first 8 bars, and changes lean toward phrase ends. The outro
  plays the hook at half speed.

- **Effects and band.** Removed the per-track Reverb/Echo/Chorus/Utility.
  Tracks now send to returns A (reverb) and B (delay). Auto Filter is added
  only where an automation note uses it. The band is picked per run
  (`BAND_ODDS` in `templates.ts`), and the bass is either a sub or a
  mid-range bassline. Verify in Live: sends land on returns A/B (default set).

- **Kick and bass too minimal.** Measured over 200 seeds: the kick played in
  46% of bars and entered 28% in. Now a soft four-on-the-floor heartbeat
  runs under the builds and the first half of the outro, so the kick plays in
  68% of bars and enters 13% in. The 2-step and half-time kicks have 3 hits
  (they used to have 2), peaks always drive four on the floor, and kick drops
  are rarer. The bass still only arrives at "Ground Arrives" (5am33r rule),
  stays through the first half of the outro, and a sub now plays on
  Operator's clean sine instead of Drift's pad-ish default.

- **"There are no rules in music production."** Every hard rule is now a
  per-run tendency in `src/liberties.ts`:
  - bass entry: late, early or from bar 1
  - a kick under the builds
  - peak four on the floor
  - silence before the drop
  - 0-2 borrowed chords
  - reharmonised breakdowns
  - a loop-back ending
  - the climax target
  - spectrum fill
  - intro/outro
  - move pace: 4/8/16 bars
  Nothing in the band is guaranteed either (only "at least three parts
  playing"). Tempos range 96-170 and modes include Major and Phrygian. A test
  checks each convention gets broken by some tracks.

## Where it's at (v0.2.0 notes)

v0.2.0 makes Tapeline 5am33r-only and turns it from an empty scaffold into a
track generator. It builds, passes 53 tests and packages to a `.ablx`. **It
hasn't been run inside Live yet**: see "Verify in Live" below.

### What changed from 0.1.0

The 0.1.0 notes list became features:

- **Only 5am33r mode.** The genre, BPM, phrase, energy, randomness and
  duration settings are gone. The dialog has one optional seed field.
- **A different track every run.** The extension makes a fresh readable seed
  (e.g. `golden-fountain-4821`) on each run, and the summary shows it so you
  can recall the track.
- **Real notes instead of empty clips**: kick, groove, hats, sub bass (the
  "generative bass line" note), acid, keys, sky texture, the hook and air.
- **"Not much happens" fixed**: a move at least every 8 bars (every 4 in
  grooves and peaks), and most moves change the notes.
- **More automation notes**: two AUTOMATION lanes say which track, which
  device and what shape. Built-in devices are loaded so the parameters exist.
- **"Why is FX empty?" fixed**: FX is now an event lane (risers, impacts,
  reverse swells, tape stops), not an optional section track.
- **"What does scene name on lanes mean?"**: the SCENE NOTES lane is now
  `SECTIONS`, and the first clip says START HERE.
- **Audio + MIDI lanes**: two audio tracks were added (Field Recording, Voice
  Memo Chops). Tracks are ordered and coloured in DRUMS/LOW/MID/HIGH/FX/AUDIO
  families. The SDK can't create group tracks, so you group them with Cmd+G.
- **"Jam loop at the first 16 bars"**: a Session-view JAM scene with 16-bar
  looping clips of every part.
- **Full spectrum, highs and lows**: there's now a hats track, and every
  section covers low, mid and high (a test enforces this).
- **Keeping mixing in mind**: a MIX NOTES lane, with one note per section.
- **The artists** (Four Tet, Floating Points, Aphex Twin, Kalkbrenner,
  Stockhausen, Fred again.., Skrillex): their ideas are encoded as techniques
  (moves). Nothing is copied from their tracks.
- **Emotion and replay value**:
  - one hook per track that keeps coming back
  - the hook is whispered in the intro
  - the hook is set over new chords in the breakdown
  - The Moment lands at the golden ratio
  - a silent beat before the drop
  - the ending leads back into bar 1

## Verify in Live (first run)

1. **Track order.** New tracks are inserted after the selected track.
   `detectInsertOrder()` creates and deletes two probe tracks to work out the
   order. Check the guide lanes end up on top.
2. **Device names.** `insertDevice` is called with: Drift, Saturator, Auto
   Filter, Utility, Echo, Electric, Chorus-Ensemble, Reverb, Wavetable,
   Hybrid Reverb, Operator and Meld. Failures are skipped and listed in the
   summary. Fix any wrong names in `TRACKS` (`templates.ts`).
3. **Note timing.** Notes are written relative to the clip start. Check the
   first note of the "Ground Arrives" bass lands on that section's first beat.
4. **JAM scene.** `createScene(-1)`, then `clipSlots[sceneIndex]`, with
   looping on.
5. **`clip.color`.** Still packed `0xRRGGBB`; confirm it's read as RGB.
6. **Speed.** About 140 clips and about 10k notes per run. Check the progress
   dialog doesn't stall.

## Ideas for next

- Fill drum racks: build a Drum Rack from your own sample folder with
  `Simpler.replaceSample()` (the path would need configuring).
- Load your field recording and voice memo onto the audio tracks
  automatically from a folder (`AudioTrack.createAudioClip`).
- Add a "re-roll this section" command on the `MidiTrack.ArrangementSelection`
  scope.
- Set initial device values with `DeviceParameter.setValue()` (e.g. Auto
  Filter cutoff starting closed on the Sky Texture).

## Commands (run from `tapeline/`)

```bash
npm install
npm test
npm run build:dev
npm run package
npm run dev          # Live open, Developer Mode on
npm run kill-host    # clear orphaned Extension Host processes
```
