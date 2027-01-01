# Tapeline · 5am33r

Tapeline is an [Ableton Extension](https://ableton.github.io/extensions-sdk)
that writes a whole new 5am33r track into your Live Set in one click: tracks
with instruments loaded, clips full of notes, a track that keeps moving, and
written instructions for automation and mixing. Every run uses a fresh seed, so
every run gives you a different track. Paste a seed back in to recall one.

It's built for one person (5am33r) and one mode. The dialog has four optional
fields: **Key**, **Scale**, **BPM** and **Seed**. Anything left on Auto is
taken from Live's Scale Mode if it's on, otherwise from the seed.

## Two modes

Pick one in the dialog, or leave it on "Surprise me" and the seed decides.

- **Calm**: space, warmth, a slow walk.
  - 96-124 BPM, mostly slow-burn and tape-dream journeys.
  - Broken, half-time or 2-step kicks, usually no kick under the builds.
  - Walking or syncopated bass, held and broken chords.
  - Fewer drops and a slower pace (changes every 8-16 bars).
  - Vocal chops become long held vocal pads.
- **Banger**: in your face, hips first.
  - 122-140 BPM, mostly false-drop and two-peak journeys.
  - Four on the floor, rolling/offbeat bass, chord stabs, heavier swing.
  - 16th shakers inside the grooves, changes every 4-8 bars, silence before
    nearly every drop, and the bass often in early.
  - **Rhythmic vocal chops** through every groove and peak, with stutters
    into the next bar.

**Vocal Chops track**: a Simpler loaded per run. Drop any
vocal in (an acapella, a voice memo, a sample) and switch Simpler to Slice
mode. The notes trigger slices from C1 upward. Tapeline writes a 2-3 slice
"word" on a syncopated rhythm with an answer bar, the Fred again../house chop
logic.

## Why it shouldn't sound like stock music (v0.3)

- **Grooves are built fresh each run.** The kick comes from 6 families (four
  on the floor, 2-step, broken, skippy, half-time, rolling). Claps, ghosts,
  hats and percussion are euclidean rhythms made from the seed. Bass has 5
  styles and keys have 5. Instruments rotate across built-in Live synths.
- **Layers loop at different lengths.** Acid is 11-16 steps, percussion 5-9
  steps and the sparkle figure 3, 5 or 7 notes. They drift against each other
  and the bar, so the mix never repeats exactly (polymeter, the Four Tet
  trick).
- **Feels played, not generated.**
  - Every player (drums, keys, bass) has consistent habits: the same push,
    drag and accents on each 16th, every bar. On top of that, only a few
    milliseconds of slop.
  - Dynamics follow the phrase: they settle after the "one", lean into the
    last bars and land the next downbeat.
  - Optional notes are written variations, decided by their spot in the
    8-bar phrase, so a fill comes back where you'd expect it. Only quiet
    ghost notes keep a little live chance.
  - A new groove gets its first 8 bars to sit. Changes lean toward the end of
    a phrase, and the outro hums the hook at half speed.
- **Harmony that isn't library-safe.**
  - Voicings are open clusters (1-5-9-10) or stacked fourths.
  - Chords hit an 8th note before the bar.
  - Calm sections sit over a tonic pedal.
  - Usually one **borrowed chord** (one note from outside the scale), often
    in the last 4 bars of the breakdown, with the hook quiet so it has the
    room. Some tracks have none, some have two.
- **A hook built to stick**: a repeated note, one big leap then a sigh back
  down, a held tension note at the end of the call, and an answer that
  repeats the start and then comes home.
- **Odd phrase lengths.** Sections can be 12, 20 or 28 bars, and moves land
  off the 4/8-bar grid too.
- **The band varies per run.** Nothing is guaranteed. Kick, bass, sky
  texture, hook and FX are in most tracks; groove, hats, acid (about 2 in 3),
  keys, sparkle, field recording and voice memo are less certain. Only the
  chosen parts get tracks. The bass is either a sub or a mid-range bassline.
- **Shared space, no per-track reverbs.** Tracks send to the set's return A
  (reverb) and B (delay), like Live's default set, with seeded send levels.
  If your template has no returns, the summary tells you.
- **The form varies.** Sections can be dropped or swapped, an acid "Bridge
  Crossing" can appear, and section names and moods change per run.
- **No rules, only tendencies** (`src/liberties.ts`). Every habit is a coin
  the seed flips per run, so some tracks break it:
  - late bass
  - a kick under the builds
  - four on the floor at the peak
  - silence before the drop
  - borrowed chords
  - reharmonised breakdowns
  - a loop-back ending
  - a golden-ratio climax
  - filling the spectrum
  - having an intro or outro
  - how often things change
  The summary's "Rules this one broke" says which.

## What you get per run

- **A journey**: one of Late Bass Arrival, Slow Burn, False Drop, Two Peaks
  or Tape Dream, laid out as sections like First Light -> Park Walk ->
  Fountains -> Ground Arrives -> Sunlight -> Held Breath -> **The Moment** ->
  Afterglow -> Walk Home. Lengths are picked so The Moment lands near a
  target: half the time the golden ratio (about 62% in), otherwise anywhere
  from 40% to 85%.
- **A key and a tempo**: mostly Dorian, Aeolian, Lydian or Mixolydian,
  sometimes Phrygian or plain major. Mostly 118-132 BPM, sometimes downtempo
  (96-115), 140 or jungle speeds (150-170). Your dialog choices or Live's
  Scale Mode win.
- **Real notes** on every MIDI track:
  - kick (four-on-the-floor or 2-step), groove (claps, rims, toms, ratchet
    fills) and hats (swung 16ths, shakers, 3-over-4 patterns)
  - a generative bass that usually arrives late ("Ground Arrives"), but
    sometimes sneaks into the build or plays from bar 1
  - an acid line that does call and response with the hook, and mutates
  - warm keys with smooth voice-leading (stabs, pulses or held chords)
  - a sky texture spanning low, mid and high
  - **the hook**: one 2-bar call-and-answer motif per track that comes back
    in every section. It's whispered in the intro, set over new chords in the
    breakdown and doubled an octave up at the peak.
  - air and sparkle: high arps, with scattered points of sound in the calm
    parts
- **Moves**: something changes every 4, 8 or 16 bars depending on the run (a
  fresh groove gets to sit first). Most moves are written into the notes: kick drops,
  ratchet fills, half-time bars, chord chops, octave jumps, acid mutations,
  false drops, a beat of total silence before the drop, and risers and
  impacts on the FX lane. Each one names the artist the idea comes from (Four
  Tet, Floating Points, Aphex Twin, Paul Kalkbrenner, Stockhausen, Fred
  again.., Skrillex).
- **Notes have chance built in**: ghost notes and ornaments use Live's note
  probability, so loops change slightly on every pass.
- **A seamless replay**: the track ends on the chord that leads back into bar 1.
- **A Session-view JAM scene**: a looping 16-bar clip of every part in the
  JAM scene. Jam on it first, then arrange.

## The cue sheet (start here)

After each run, Tapeline writes a **cue sheet** and opens it in your browser,
so it sits next to Live instead of in a dialog that blocks it. It's the same
plan, readable:

- one block per section, with the feeling, bar range, time range and what's
  playing
- every bar where something happens, with the bar number matching Live's
  ruler
- what you'll already hear, marked "in the notes"
- what needs your hands (mostly automation to draw), as checkboxes that
  remember being ticked
- a "Before you start" list: kits, samples, the vocal, the JAM scene
- "Only my jobs" hides everything except the homework

Sheets are saved in the extension's storage folder under
`cue-sheets/<seed>.html`; the path is in the summary. To get the sheet for a
track you already made, right-click a track header, choose **Tapeline: Cue
Sheet Only (no tracks)**, and enter the same seed, mode, key and BPM. Nothing
gets added to your set. `cue-sheet-example.html` in this folder is a sample.

## What lands in Live

- **Tracks with plain names** for what they play: Kick, Drums, Hats, Bass,
  Acid, Chords, Pad, Lead, Arp, FX, Vocal Chops, Field Recording and Vocal
  (only the ones in this run's band). They're ordered and coloured by family
  (drums, bass, harmony, top, FX, vocals, audio). The SDK can't create group
  tracks, so select a family and press Cmd+G.
- **Clips with notes and no names.** Locators mark the sections, and the cue
  sheet holds the plan. Nothing is cluttering the Arrangement.
- **Tempo** set on the project.
- **Scale:** the SDK can read Live's scale but can't set it, for the project
  or for a clip. The smooth way is to set Live's scale first and leave
  Key/Scale on Auto, so everything matches. If you pick a key in the dialog
  that differs from Live's, the summary and the top of the cue sheet tell you
  exactly which scale to choose.
- **A JAM scene** in Session view.
- **Drum Racks and Simplers** ready for your samples, and synth slots
  either filled with Live synths or left empty for yours.

**Sample tracks come wired and waiting.** Kick, Drums, Hats and FX each get a
Drum Rack with an empty Simpler on exactly the pads the notes hit; Vocal
Chops gets a Simpler. Drag a sample onto a pad and it plays what Tapeline
wrote. Or drop a whole kit preset on a drum track, since the pads follow the
standard layout. The audio tracks wait for your field recording and vocal,
and the cue sheet's setup steps say exactly which bars each one is meant for.

**Instruments are separate from effects.** In the dialog, pick "Leave synth
tracks empty: I'll load mine" and Bass, Chords, Pad, Lead, Arp and Acid come
without a synth. Drop Serum, Diva or anything else on them. The choice is
remembered. Either way, effects sit after the instrument and automation only
targets effects and mixer controls, so swapping synths never breaks anything.

**Bass mode: grime, wave and kuthu for the club.** Pick "Bass" in the dialog
and you get a song, not a journey: DJ intro, verses, pre-hook with a snare
roll, hook, Hook 2 (same tune, VIP bassline), a switch-up (often a Kuthu
Break: the beat flips into parai triplets), the final hook and a DJ outro.
- One flavour runs the verses and hooks (grime half-time + square bass, wave
  rolls + sliding 808, or kuthu parai in 6/8 triplets); another takes the
  switch-up and Hook 2's bassline.
- Every hook plays the same lead and chops, with a two-beat crowd gap on bar 8.
- DJ-ready: drums from bar 1, drums-only intro and outro, sections on 8-bar
  lines, the first drop on a 32-bar line (bar 33/65/97), 140 BPM most runs.
  The cue sheet's "For DJs" box has the Camelot key, drop bars and a filename.
- Your vocal: the setup steps say which bars are verses (mids kept clear) and
  which are hooks. "Surprise me" still picks Calm or Banger; Bass is on request.

**Your sample library on the pads.** With "Drum and FX sounds: From my
sample library" (the default), every Drum Rack pad, the FX pads and the Vocal
Chops Simpler get a sample from `/Volumes/5am33r/Samples`, picked per run by
folder and file name (kicks from kick folders, closed hats from closed-hat
folders...). Calm leans on soft/real/vintage folders, Banger on house/EDM,
Bass mode on trap/hip-hop; kuthu tracks put parai and thavil/dholak one-shots
on the tom pads. Same seed, same samples. The first run indexes the drive
(~10 s), then it's cached for a week (`sample-index.json` in the extension's
storage). Drive unplugged: placeholders. Another location: set `sampleRoot`
in `settings.json`. The cue sheet lists every sample it loaded.

**Your MIDI packs.** The same scan reads the producer MIDI packs on the
drive (Unison MIDI Chord Pack, Slate Digital progressions, Unison Essential
MIDI Basslines...). Most runs take one of those progressions with its real
voicings, fitted into the run's key and scale; some runs play one of your
basslines' grooves on the chords. Full-song MIDI (the `/Volumes/5am33r/MIDI`
folder: covers of real songs) is left alone on purpose.

**LLM judge (optional).** Right-click → Tapeline: Open Settings, paste an
OpenAI API key into `openaiApiKey` (or an Anthropic one into
`anthropicApiKey`). OpenAI's default model is `chat-latest`, which follows
their newest ChatGPT model; put a specific one in `judgeModel` if you like. Then, when you're online, one call
per track sees the track (mode, key, BPM, sections, moods) plus shortlists
of your samples and progressions, and picks a kit that belongs together, the
progression that fits, and a title. It judges by pack/folder/file names (it
can't hear). Its picks are saved per seed, so recalling a track gives the
same track. No key, offline or a bad answer: the rule-based picks stand.
`judge: "off"` turns it off; `judgeProvider` picks the API when both keys are set.

## Requirements

- **Ableton Live 12.4.5 Suite Beta** or later, with **Developer Mode** on
  (Settings -> Extensions).
- **Node.js >= 24**.
- The Ableton Extensions SDK and CLI **1.0.0-beta.2**, vendored in `vendor/`
  (Ableton's standard setup; to upgrade, follow the SDK zip's `UPGRADE.md`).

## Run it

```bash
cd tapeline
npm install
npm run dev     # with Live open: builds, then attaches to Live
```

Wait for `[tapeline] activated …`, leave the terminal running, then
right-click any track header and choose **Tapeline: Generate 5am33r Track**.
Set Key/Scale/BPM or leave them on Auto, then press Enter. To recall a
track, paste its seed and set the same Key/Scale/BPM. It all goes
in as one undo step.

If you get `Extension Host bring-up timed out (control channel handshake)`,
run `npm run kill-host` and try again. If that still fails, restart Live.

## Develop

```bash
npm test             # generator checks (no Live needed)
npm run build:dev    # typecheck + bundle with sourcemap
npm run package      # build + tapeline-<version>.ablx
```

The tests check what matters musically and for Live:

- the same seed always gives the same track, and different seeds give
  different tracks
- clips never overlap on a track
- notes are valid MIDI
- every convention gets broken by some tracks (no hidden rules creeping back)
- when a run picks a habit (late bass, silence before the drop, loop-back
  ending), the notes really do it
- the kick carries most of the track on average
- notes stay in the scale outside the borrowed-chord windows
- fresh seeds differ even when `Math.random` repeats
- no two bars of hats or acid in a groove are copies

## Layout

```
src/
  extension.ts          menu command, seed dialog, Live scale, summary
  abletonAdapter.ts     tracks, devices, clips + notes, JAM scene, locators
  generator.ts          generateSet(): seed -> whole track plan (pure)
  templates.ts          5am33r tracks, colours, devices, section blueprints
  arrangementRecipes.ts journeys + climax-target layout
  liberties.ts          which conventions this run follows or breaks
  modes.ts              Calm and Banger: how each mode tilts the odds
  moves.ts              moves, automation notes, mix notes
  parts.ts              note generators (drums, bass, acid, keys, texture, hook, air)
  theory.ts             keys, modes, progressions, voice-leading
  random.ts             seeded PRNG
  seed.ts               fresh seed per run (clock + crypto + counter)
  ui/interface.html     the one-field dialog
```
