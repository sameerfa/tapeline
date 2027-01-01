import { initialize, type ActivationContext, type ExtensionContext } from "@ableton-extensions/sdk";
import dialogHtml from "./ui/interface.html";
import { generateSet } from "./generator.js";
import { applyToLive, type ApplyReport } from "./abletonAdapter.js";
import { type GeneratedSet, type TapelineParams } from "./types.js";
import { freshSeed } from "./seed.js";
import { type Mode } from "./modes.js";
import { buildCueSheetHtml } from "./cueSheet.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeCueSheetIndex } from "./cueSheetIndex.js";
import { candidatesFor, type SampleEntry } from "./library.js";
import { loadLibrary, type Library } from "./sampleScan.js";
import { askJudge, judgeModelFor, type JudgeProvider } from "./judge.js";
import { SeededRandom } from "./random.js";
import { type SamplePicks } from "./abletonAdapter.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const COMMAND_ID = "tapeline.generate";
const MENU_TITLE = "Tapeline: Generate 5am33r Track";
const CUE_COMMAND_ID = "tapeline.cueSheet";
const CUE_MENU_TITLE = "Tapeline: Cue Sheet Only (no tracks)";
const LIST_COMMAND_ID = "tapeline.cueSheets";
const SETTINGS_COMMAND_ID = "tapeline.settings";
const SETTINGS_MENU_TITLE = "Tapeline: Open Settings";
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
const storageDir = (context: ExtensionContext<"1.0.0">): string =>
  context.environment.storageDirectory ?? context.environment.tempDirectory ?? tmpdir();

async function withinProgress<T>(context: ExtensionContext<"1.0.0">, text: string, fn: () => Promise<T>): Promise<T> {
  return (await context.ui.withinProgressDialog(text, { progress: 0 }, async (update) => {
    await update(text, 20);
    return fn();
  })) as T;
}

/** What the judge chose for a seed, saved so recalling the seed gives the same track. */
type JudgeCache = { model: string; pads: Record<string, string>; progression?: string; title?: string; why?: string };
const slotOf = (track: string, label: string): string => `${track} · ${label}`;

/**
 * Everything that decides sounds and harmony: your sample library, your MIDI
 * packs, and the LLM judge (when there's a key and internet). Returns the
 * final set and the sample per pad.
 */
async function planTrack(
  context: ExtensionContext<"1.0.0">,
  params: TapelineParams,
  settings: Settings,
  useSamples: boolean,
  mayAskJudge: boolean,
): Promise<{ set: GeneratedSet; picks: SamplePicks; notes: string[]; root: string }> {
  const root = settings.sampleRoot ?? DEFAULT_SAMPLE_ROOT;
  const notes: string[] = [];
  let lib: Library | null = null;
  try {
    lib = await withinProgress(context, "Tapeline: reading your samples and MIDI packs (slow only the first time)...", () =>
      loadLibrary(root, join(storageDir(context), "sample-index.json")));
  } catch (e) {
    console.error("[tapeline] could not read the sample library", e);
  }
  if (!lib) notes.push(`Library not found at ${root} (drive unplugged?): ${useSamples ? "placeholders on the pads, " : ""}no chords from your MIDI packs`);

  const cachePath = join(storageDir(context), "judge", `${params.seed}.json`);
  let judged: JudgeCache | null = null;
  try {
    judged = JSON.parse(readFileSync(cachePath, "utf8")) as JudgeCache;
  } catch {
    // never judged
  }
  const make = (progression?: string): GeneratedSet =>
    generateSet({ ...params, ...(lib ? { midiBook: lib.book } : {}), ...(progression ? { picks: { progression } } : {}) });
  let set = make(judged?.progression);

  // Shortlists per pad; the first entry is the pick when no judge runs.
  const slots: { track: string; label: string; candidates: SampleEntry[] }[] = [];
  if (useSamples && lib) {
    for (const t of set.tracks) {
      const labels = t.drumPads?.map((p) => p.label) ?? (t.role === "chops" ? ["vocal"] : []);
      for (const label of labels) slots.push({ track: t.name, label, candidates: candidatesFor(lib.samples, label, set, t.name, 10) });
    }
  }

  const access = judgeAccess(settings);
  if (!judged && mayAskJudge && settings.judge !== "off") {
    if (!access) {
      notes.push("LLM judge: off. To turn it on, put your OpenAI API key in Tapeline: Open Settings");
    } else if (lib) {
      const rel = (p: string): string => (p.startsWith(root) ? p.slice(root.length + 1) : p);
      const bright = set.key.intervals[2] === 4;
      const progressions = new SeededRandom(`${set.seed}:judge`)
        .shuffle(lib.book.progressions.filter((p) => p.minor !== bright))
        .slice(0, 16)
        .map((p) => ({ id: p.id, name: p.name }));
      const pads = slots.filter((x) => x.candidates.length > 0).map((x) => ({ slot: slotOf(x.track, x.label), candidates: x.candidates.map((c) => rel(c.path)) }));
      const model = judgeModelFor(access.provider, settings.judgeModel);
      const result = await withinProgress(context, `Tapeline: the LLM judge (${model}) is picking your sounds...`, () =>
        askJudge({ set, pads, progressions }, { ...access, model }));
      if (result.answer) {
        const a = result.answer;
        judged = {
          model,
          pads: Object.fromEntries(Object.entries(a.pads).map(([slot, i]) => [slot, slots.find((x) => slotOf(x.track, x.label) === slot)?.candidates[i]?.path ?? ""])),
          ...(a.progression ? { progression: a.progression } : {}),
          ...(a.title ? { title: a.title } : {}),
          ...(a.why ? { why: a.why } : {}),
        };
        try {
          mkdirSync(join(cachePath, ".."), { recursive: true });
          writeFileSync(cachePath, JSON.stringify(judged, null, 2), "utf8");
        } catch (e) {
          console.error("[tapeline] could not save the judge's picks", e);
        }
        if (a.progression) set = make(a.progression);
      } else {
        notes.push(`LLM judge: skipped (${result.error ?? "no answer"}), Tapeline picked by itself`);
      }
    }
  }

  // The judge's choice where it made one (and the file is still there), else
  // the shortlist's first. Never the same file twice in one track.
  const picks: SamplePicks = new Map();
  const used = new Set<string>();
  for (const x of slots) {
    const preferred = judged?.pads[slotOf(x.track, x.label)];
    const options = [...(preferred && existsSync(preferred) ? [preferred] : []), ...x.candidates.map((c) => c.path)];
    const path = options.find((p) => !used.has(p));
    if (!path) continue;
    used.add(path);
    if (!picks.has(x.track)) picks.set(x.track, new Map());
    picks.get(x.track)!.set(x.label, path);
  }
  if (judged) {
    set = {
      ...set,
      judge: { model: judged.model, ...(judged.why ? { why: judged.why } : {}) },
      ...(judged.title ? { title: judged.title } : {}),
      ...(judged.title && set.dj ? { dj: { ...set.dj, fileName: set.dj.fileName.replace("Track Name", judged.title) } } : {}),
    };
  }
  return { set, picks, notes, root };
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
  /** Where your samples and MIDI packs live. */
  sampleRoot?: string;
  /** "auto": ask the LLM judge when there's a key and internet. "off": never. */
  judge?: "auto" | "off";
  /** Which API the judge uses. Empty: whichever key is filled in (OpenAI first). */
  judgeProvider?: JudgeProvider | "";
  /** Empty: the provider's default (OpenAI "chat-latest", which follows their newest model). */
  judgeModel?: string;
  /** API keys stay in this file, on your Mac. Fill in one. */
  openaiApiKey?: string;
  anthropicApiKey?: string;
};
const DEFAULT_SAMPLE_ROOT = "/Volumes/5am33r/Samples";
/** Which provider and key the judge uses, or null when no key is set. */
function judgeAccess(settings: Settings): { provider: JudgeProvider; apiKey: string } | null {
  const openai = settings.openaiApiKey?.trim();
  const anthropic = settings.anthropicApiKey?.trim();
  if (settings.judgeProvider === "anthropic" && anthropic) return { provider: "anthropic", apiKey: anthropic };
  if (settings.judgeProvider === "openai" && openai) return { provider: "openai", apiKey: openai };
  if (openai) return { provider: "openai", apiKey: openai };
  if (anthropic) return { provider: "anthropic", apiKey: anthropic };
  return null;
}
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

function buildSummaryHtml(set: GeneratedSet, report: ApplyReport, cue: { path?: string; opened: boolean }, step: string | null, notes: string[] = []): string {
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
<h1>Tapeline · ${set.title ? `${escapeHtml(set.title)} · ` : ""}${escapeHtml(s.modeName)} · ${escapeHtml(s.journeyName)}</h1>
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
${notes.length ? `<ul>${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul>` : ""}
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
      const params: TapelineParams = {
        seed: choice.seed,
        ...(choice.trackMode ? { mode: choice.trackMode } : {}),
        instruments: choice.instruments,
        ...(liveScale ? { liveScale } : {}),
        ...(choice.bpm !== undefined ? { bpm: choice.bpm } : {}),
        ...(Object.keys(key).length > 0 ? { key } : {}),
      };
      // Cue-sheet-only runs reuse the judge's saved picks but never call it.
      const plan = await planTrack(context, params, settings, buildTracks && choice.samples === "library", buildTracks);
      const set = plan.set;
      console.log(`[tapeline] seed ${set.seed}: ${set.summary.journeyName}, ${set.summary.keyLabel}, ${set.bpm} BPM`);
      const step = scaleStep(set, liveScale);
      if (!buildTracks) {
        // Recall the plan for a track you already made: same seed, same picks.
        saveAndOpenCueSheet(context, set, step);
        return;
      }
      const report = await applyToLive(context, set, plan.picks);
      const cue = saveAndOpenCueSheet(context, set, step, report.samples.map((x) => ({ ...x, path: x.path.startsWith(plan.root) ? x.path.slice(plan.root.length + 1) : x.path })));
      await context.ui.showModalDialog(dataUrl(buildSummaryHtml(set, report, cue, step, plan.notes)), 520, 640);
    })().catch((e: unknown) => console.error("[tapeline]", e));
  };
  context.commands.registerCommand(COMMAND_ID, () => run(true));
  context.commands.registerCommand(CUE_COMMAND_ID, () => run(false));
  context.commands.registerCommand(SETTINGS_COMMAND_ID, () => {
    // Every option spelled out, so the file explains itself. Opens in a text editor.
    const current = loadSettings(context);
    const full: Settings = {
      instruments: current.instruments ?? "live",
      samples: current.samples ?? "library",
      sampleRoot: current.sampleRoot ?? DEFAULT_SAMPLE_ROOT,
      judge: current.judge ?? "auto",
      judgeProvider: current.judgeProvider ?? "",
      // The old default was a Claude model; clear it so each provider uses its own default.
      judgeModel: current.judgeModel === "claude-sonnet-5-5" ? "" : (current.judgeModel ?? ""),
      openaiApiKey: current.openaiApiKey ?? "",
      anthropicApiKey: current.anthropicApiKey ?? "",
    };
    saveSettings(context, full);
    const path = settingsPath(context);
    try {
      const [cmd, args] = process.platform === "darwin" ? ["open", ["-t", path]] : process.platform === "win32" ? ["notepad", [path]] : ["xdg-open", [path]];
      spawn(cmd as string, args as string[], { detached: true, stdio: "ignore" }).unref();
    } catch (e) {
      console.error("[tapeline] could not open settings", e);
    }
  });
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
    for (const [title, id] of [[MENU_TITLE, COMMAND_ID], [CUE_MENU_TITLE, CUE_COMMAND_ID], [LIST_MENU_TITLE, LIST_COMMAND_ID], [SETTINGS_MENU_TITLE, SETTINGS_COMMAND_ID]] as const) {
      context.ui
        .registerContextMenuAction(scope, title, id)
        .catch((e: unknown) => console.error(`[tapeline] menu registration failed (${scope})`, e));
    }
  });
}
