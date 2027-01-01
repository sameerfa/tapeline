import { initialize, type ActivationContext, type ExtensionContext } from "@ableton-extensions/sdk";
import dialogHtml from "./ui/interface.html";
import { generateSet } from "./generator.js";
import { applyToLive, type ApplyReport } from "./abletonAdapter.js";
import { type GeneratedSet, type TapelineParams } from "./types.js";
import { freshSeed } from "./seed.js";
import { type Mode } from "./modes.js";
import { buildCueSheetHtml } from "./cueSheet.js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeCueSheetIndex } from "./cueSheetIndex.js";
import { pickSamples, type SampleEntry } from "./library.js";
import { loadLibrary } from "./sampleScan.js";
import { type SamplePicks } from "./abletonAdapter.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const COMMAND_ID = "tapeline.generate";
const MENU_TITLE = "Tapeline: Generate 5am33r Track";
const CUE_COMMAND_ID = "tapeline.cueSheet";
const CUE_MENU_TITLE = "Tapeline: Cue Sheet Only (no tracks)";
const LIST_COMMAND_ID = "tapeline.cueSheets";
const LIST_MENU_TITLE = "Tapeline: Open Cue Sheets";

function cueSheetDir(context: ExtensionContext<"1.0.0">): string {
  const base = context.environment.storageDirectory ?? context.environment.tempDirectory ?? tmpdir();
  return join(base, "cue-sheets");
}

function openInBrowser(path: string): boolean {
  try {
    const [cmd, args] = process.platform === "win32"
      ? ["cmd", ["/c", "start", "", path]]
      : [process.platform === "darwin" ? "open" : "xdg-open", [path]];
    spawn(cmd as string, args as string[], { detached: true, stdio: "ignore" }).unref();
    return true;
  } catch (e) {
    console.error(`[tapeline] could not open ${path}`, e);
    return false;
  }
}


/**
 * Writes the cue sheet next to the extension's storage and opens it in the
 * default browser, so it can sit beside Live (dialogs would block Live).
 */
/** Picks one library sample per pad (and a vocal for the chop Simpler). */
async function samplePicks(context: ExtensionContext<"1.0.0">, set: GeneratedSet, root: string): Promise<{ picks: SamplePicks; note?: string }> {
  const picks: SamplePicks = new Map();
  let library: SampleEntry[] | null = null;
  try {
    const cache = join(context.environment.storageDirectory ?? context.environment.tempDirectory ?? tmpdir(), "sample-index.json");
    library = (await context.ui.withinProgressDialog("Tapeline: reading your sample library...", { progress: 0 }, async (update) => {
      await update("Indexing samples (only slow the first time)...", 10);
      return loadLibrary(root, cache);
    })) as SampleEntry[] | null;
  } catch (e) {
    console.error("[tapeline] could not read the sample library", e);
  }
  if (!library) return { picks, note: `Sample library not found at ${root} (drive unplugged?): the pads got placeholders` };
  for (const t of set.tracks) {
    const labels = t.drumPads?.map((p) => p.label) ?? (t.role === "chops" ? ["vocal"] : []);
    if (labels.length === 0) continue;
    const chosen = pickSamples(library, labels, set, t.name);
    if (chosen.length > 0) picks.set(t.name, new Map(chosen.map((c) => [c.label, c.path])));
  }
  return { picks };
}

function saveAndOpenCueSheet(
  context: ExtensionContext<"1.0.0">,
  set: GeneratedSet,
  step: string | null,
  samples: { track: string; label: string; path: string }[] = [],
): { path?: string; opened: boolean } {
  try {
    const dir = cueSheetDir(context);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${set.seed}.html`);
    writeFileSync(path, buildCueSheetHtml(set, step ? [step] : [], samples), "utf8");
    try {
      writeCueSheetIndex(dir);
    } catch (e) {
      console.error("[tapeline] could not update the cue sheet index", e);
    }
    const opened = openInBrowser(path);
    console.log(`[tapeline] cue sheet: ${path}`);
    return { path, opened };
  } catch (e) {
    console.error("[tapeline] could not write the cue sheet", e);
    return { opened: false };
  }
}

function dataUrl(html: string): string {
  return `data:text/html,${encodeURIComponent(html)}`;
}

type DialogChoice = { seed: string; trackMode?: Mode; instruments: "live" | "own"; samples: "library" | "placeholders"; root?: number; mode?: string; bpm?: number };

/** Small settings file in the extension's storage, so choices stick between runs. */
type Settings = {
  instruments?: "live" | "own";
  samples?: "library" | "placeholders";
  /** Where your samples live. Edit settings.json to point somewhere else. */
  sampleRoot?: string;
};
const DEFAULT_SAMPLE_ROOT = "/Volumes/5am33r/Samples";
function settingsPath(context: ExtensionContext<"1.0.0">): string {
  return join(context.environment.storageDirectory ?? context.environment.tempDirectory ?? tmpdir(), "settings.json");
}
function loadSettings(context: ExtensionContext<"1.0.0">): Settings {
  try {
    return JSON.parse(readFileSync(settingsPath(context), "utf8")) as Settings;
  } catch {
    return {};
  }
}
function saveSettings(context: ExtensionContext<"1.0.0">, settings: Settings): void {
  try {
    const path = settingsPath(context);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, JSON.stringify(settings, null, 2), "utf8");
  } catch (e) {
    console.error("[tapeline] could not save settings", e);
  }
}

/** Dialog returns {seed, root, mode, bpm} (blank = auto) or null when cancelled. */
function parseDialog(raw: string): DialogChoice | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return null;
    const p = parsed as Record<string, unknown>;
    const seed = typeof p.seed === "string" && p.seed.trim() ? p.seed.trim() : freshSeed();
    const root = typeof p.root === "number" && p.root >= 0 && p.root <= 11 ? p.root : undefined;
    const mode = typeof p.mode === "string" && p.mode ? p.mode : undefined;
    const bpm = typeof p.bpm === "number" && Number.isFinite(p.bpm) && p.bpm > 0 ? p.bpm : undefined;
    const trackMode = p.trackMode === "calm" || p.trackMode === "banger" || p.trackMode === "bass" ? p.trackMode : undefined;
    const instruments = p.instruments === "own" ? "own" : "live";
    const samples = p.samples === "placeholders" ? "placeholders" : "library";
    return {
      seed,
      instruments,
      samples,
      ...(trackMode ? { trackMode } : {}),
      ...(root !== undefined ? { root } : {}),
      ...(mode ? { mode } : {}),
      ...(bpm !== undefined ? { bpm } : {}),
    };
  } catch {
    return null;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * The SDK can read Live's scale but not set it (project or clip). When the
 * track's key isn't what Live is set to, say exactly what to pick.
 */
function scaleStep(set: GeneratedSet, live: TapelineParams["liveScale"]): string | null {
  const same = live
    && ((live.root % 12) + 12) % 12 === set.key.root
    && live.intervals.length === set.key.intervals.length
    && live.intervals.every((iv, i) => iv === set.key.intervals[i]);
  if (same) return null;
  const turnOn = live ? "" : "turn on Scale Mode and ";
  return `In Live, ${turnOn}set the scale to ${set.key.label} (Scale chooser, top left). Tapeline can't set it for you: the SDK can only read it. Then the piano roll highlights the right notes for editing.`;
}

function buildSummaryHtml(set: GeneratedSet, report: ApplyReport, cue: { path?: string; opened: boolean }, step: string | null): string {
  const s = set.summary;
  const rows = s.sections
    .map(
      (sec, i) =>
        `<tr${sec.startBar === s.momentBar ? ' class="moment"' : ""}><td>${String(i + 1).padStart(2, "0")}</td><td>${escapeHtml(sec.name)}</td><td class="num">${sec.startBar + 1}</td><td class="num">${sec.lengthBars}</td><td class="dim">${escapeHtml(sec.mood)}</td></tr>`,
    )
    .join("");
  const influences = s.influences.map((i) => `${escapeHtml(i.influence)} ${i.moves}`).join(" · ");
  const todos = s.todos.map((t) => `<li><b>${escapeHtml(t.track)}</b>: ${escapeHtml(t.todo)}</li>`).join("");
  const returnsNote = report.returns < 2
    ? `<p class="warn">Your set has ${report.returns} return track(s). Tracks send to return A (reverb) and B (delay), like Live's default set: add those to hear the space.</p>`
    : "";
  const bandNames = set.tracks.map((t) => t.name);
  const failed = report.failedDevices.length
    ? `<p class="warn">Live refused these devices (load them by hand): ${report.failedDevices.map(escapeHtml).join(", ")}</p>`
    : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" />
<style>
:root{--bg:hsl(0,0%,21%);--fg:hsl(0,0%,71%);--dim:hsl(0,0%,45%);--line:hsl(0,0%,12%);--accent:hsl(31,100%,67%)}
*{box-sizing:border-box;margin:0}
html{background:var(--bg);color:var(--fg);font-family:"AbletonSansSmall",sans-serif;font-size:11.5px;height:100%}
body{padding:1.2em;display:flex;flex-direction:column;gap:.75em;height:100%;overflow:auto}
h1{color:#fff;font-size:1.3rem}
h2{color:#fff;font-size:1rem;margin-top:.2em}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:.2em .8em}
.meta span{color:var(--dim)}
.seed{user-select:all;color:var(--accent);font-weight:700}
ul{padding-left:1.2em;display:flex;flex-direction:column;gap:.15em}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:.18em .3em;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--dim);font-weight:500}
.num{text-align:right;font-variant-numeric:tabular-nums}
.dim{color:var(--dim)}
tr.moment td{color:var(--accent)}
.warn{color:hsl(0,80%,70%)}
.buttons{display:flex;justify-content:flex-end}
button{background:hsl(0,0%,16%);color:var(--fg);border:1px solid hsl(0,0%,7%);height:24px;padding:0 1.2em;border-radius:12px;cursor:pointer}
button:active{color:hsl(0,0%,7%);background:var(--accent)}
</style>
<script>
function done(){var m={method:"close_and_send",params:["{}"]};
if(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.live)window.webkit.messageHandlers.live.postMessage(m);
else if(window.chrome&&window.chrome.webview)window.chrome.webview.postMessage(m);}
document.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key==="Escape")done();});
</script></head><body>
<h1>Tapeline · ${escapeHtml(s.modeName)} · ${escapeHtml(s.journeyName)}</h1>
<p class="dim">${escapeHtml(s.journeyDescription)}</p>
<div class="meta">
<div><span>Key</span> ${escapeHtml(s.keyLabel)}${s.keyFromLive ? " (from Live's scale)" : ""}</div>
<div><span>Tempo</span> ${s.bpm} BPM</div>
<div><span>Length</span> ${s.totalBars} bars · ${escapeHtml(s.durationLabel)}</div>
${set.dj
    ? `<div><span>First drop</span> bar ${s.momentBar + 1}</div>
<div><span>For DJs</span> ${escapeHtml(set.dj.camelot)} (${escapeHtml(set.dj.keyName)}) · ${set.dj.introDrumBars} bars drums-only in, ${set.dj.outroDrumBars} out</div>`
    : `<div><span>The Moment</span> bar ${s.momentBar + 1} (${Math.round(s.momentRatio * 100)}% in)</div>`}
<div><span>Moves</span> ${s.movesCount} · <span>Automation notes</span> ${s.automationCount}</div>
<div><span>Seed</span> <span class="seed">${escapeHtml(s.seed)}</span></div>
<div><span>Borrowed chords</span> ${s.borrowedChords.length ? s.borrowedChords.map((b) => `${escapeHtml(b.label)} at bar ${b.bar + 1}`).join(", ") : "none"}</div>
<div><span>Groove</span> ${escapeHtml(set.styleLabel)}</div>
<div><span>Instruments</span> ${escapeHtml(set.palette)}</div>
<div><span>The band</span> ${escapeHtml(bandNames.join(", "))}</div>
</div>
<h2>Rules this one broke</h2>
<p>${s.libertiesTaken.length ? s.libertiesTaken.map(escapeHtml).join(" · ") : "none, it played it straight this time"}</p>
${step ? `<p class="warn"><b>Do this first:</b> ${escapeHtml(step)}</p>` : ""}
<h2>How to read it</h2>
<ul>
<li><b>The cue sheet</b> (opened in your browser) is the plan: sections, what changes where, and your jobs with checkboxes.</li>
<li><b>Locators</b> mark the sections in the Arrangement.</li>
<li><b>Session view</b>: the JAM scene loops 16 bars of everything. Jam first, then arrange.</li>
<li>Track families share a colour: select one family (drums, bass, harmony, top) and press Cmd+G to group.</li>
<li>Space is shared: every track sends to return A (reverb) and B (delay). Auto Filter is only on tracks with a filter note.</li>
</ul>
<h2>Still yours to drop in</h2>
<ul>${todos}</ul>
${failed}
${returnsNote}
${cue.path ? `<p><b>Cue sheet</b>${cue.opened ? " opened in your browser" : ""}: <span class="seed">${escapeHtml(cue.path)}</span></p>` : ""}
<h2>Borrowed techniques</h2>
<p>${influences}</p>
<table>
<thead><tr><th>#</th><th>Section</th><th class="num">Bar</th><th class="num">Bars</th><th>Feeling</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<p class="dim">To get this exact track back: paste the seed, and pick the same mode, key, scale and BPM (or leave them on Auto if they were).</p>
<div class="buttons"><button onclick="done()">Close</button></div>
</body></html>`;
}

function readLiveScale(context: ExtensionContext<"1.0.0">): TapelineParams["liveScale"] {
  try {
    const song = context.application.song;
    if (!song.scaleMode) return undefined;
    return {
      root: Number(song.rootNote),
      intervals: song.scaleIntervals.map((i) => Number(i)),
      name: song.scaleName,
    };
  } catch (e) {
    console.error("[tapeline] could not read Live's scale", e);
    return undefined;
  }
}

export function activate(activation: ActivationContext) {
  const context = initialize(activation, "1.0.0");
  const song = context.application.song;
  console.log(`[tapeline] activated. Tempo ${song.tempo} bpm, ${song.tracks.length} tracks.`);

  const run = (buildTracks: boolean): void => {
    void (async () => {
      const settings = loadSettings(context);
      let html = settings.instruments === "own"
        ? dialogHtml.replace('<option value="own">', '<option value="own" selected>')
        : dialogHtml;
      if (settings.samples === "placeholders") html = html.replace('<option value="placeholders">', '<option value="placeholders" selected>');
      const raw = await context.ui.showModalDialog(dataUrl(html), 400, 520);
      const choice = parseDialog(raw);
      if (!choice) return; // cancelled
      saveSettings(context, { ...settings, instruments: choice.instruments, samples: choice.samples });

      const liveScale = readLiveScale(context);
      const key = {
        ...(choice.root !== undefined ? { root: choice.root } : {}),
        ...(choice.mode ? { mode: choice.mode } : {}),
      };
      const set = generateSet({
        seed: choice.seed,
        ...(choice.trackMode ? { mode: choice.trackMode } : {}),
        instruments: choice.instruments,
        ...(liveScale ? { liveScale } : {}),
        ...(choice.bpm !== undefined ? { bpm: choice.bpm } : {}),
        ...(Object.keys(key).length > 0 ? { key } : {}),
      });
      console.log(`[tapeline] seed ${set.seed}: ${set.summary.journeyName}, ${set.summary.keyLabel}, ${set.bpm} BPM`);
      const step = scaleStep(set, liveScale);
      if (!buildTracks) {
        // Recall the plan for a track you already made: same seed, same picks.
        saveAndOpenCueSheet(context, set, step);
        return;
      }
      const sampleRoot = settings.sampleRoot ?? DEFAULT_SAMPLE_ROOT;
      const picks = choice.samples === "library" ? await samplePicks(context, set, sampleRoot) : { picks: new Map() as SamplePicks };
      const report = await applyToLive(context, set, picks.picks);
      if (picks.note) report.failedDevices.push(picks.note);
      const cue = saveAndOpenCueSheet(context, set, step, report.samples.map((s) => ({ ...s, path: s.path.startsWith(sampleRoot) ? s.path.slice(sampleRoot.length + 1) : s.path })));
      await context.ui.showModalDialog(dataUrl(buildSummaryHtml(set, report, cue, step)), 520, 640);
    })().catch((e: unknown) => console.error("[tapeline]", e));
  };
  context.commands.registerCommand(COMMAND_ID, () => run(true));
  context.commands.registerCommand(CUE_COMMAND_ID, () => run(false));
  context.commands.registerCommand(LIST_COMMAND_ID, () => {
    try {
      const dir = cueSheetDir(context);
      mkdirSync(dir, { recursive: true });
      openInBrowser(writeCueSheetIndex(dir));
    } catch (e) {
      console.error("[tapeline] could not open the cue sheets", e);
    }
  });

  (["MidiTrack", "AudioTrack"] as const).forEach((scope) => {
    for (const [title, id] of [[MENU_TITLE, COMMAND_ID], [CUE_MENU_TITLE, CUE_COMMAND_ID], [LIST_MENU_TITLE, LIST_COMMAND_ID]] as const) {
      context.ui
        .registerContextMenuAction(scope, title, id)
        .catch((e: unknown) => console.error(`[tapeline] menu registration failed (${scope})`, e));
    }
  });
}
