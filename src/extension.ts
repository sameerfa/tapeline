import { initialize, type ActivationContext } from "@ableton-extensions/sdk";
import dialogHtml from "./ui/interface.html";
import { generateSet } from "./generator.js";
import { applyToLive } from "./abletonAdapter.js";
import {
  type TapelineParams,
  type EnergyCurve,
  type PhraseLengthBars,
  type SummaryReport,
} from "./types.js";

const COMMAND_ID = "tapeline.generate";
const MENU_TITLE = "Tapeline: Generate Live Set Template";

function dataUrl(html: string): string {
  return `data:text/html,${encodeURIComponent(html)}`;
}

/** Validates and normalizes the raw object returned by the parameter dialog. */
function parseParams(raw: string): TapelineParams | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;

  const p = parsed as Record<string, unknown>;
  const genreId = typeof p.genreId === "string" ? p.genreId : "";
  if (!genreId) return null;

  const durationSecondsRaw = Number(p.durationSeconds);
  const durationSeconds =
    Number.isFinite(durationSecondsRaw) && durationSecondsRaw > 0
      ? durationSecondsRaw
      : undefined;
  const phraseLengthBars = (Number(p.phraseLengthBars) || 16) as PhraseLengthBars;
  const bpm = Number(p.bpm) || 120;
  const randomness = Math.max(0, Math.min(100, Number(p.randomness) || 0));
  const energyCurve = (p.energyCurve as EnergyCurve) || "wave";
  const seed = typeof p.seed === "string" && p.seed.trim() ? p.seed.trim() : undefined;

  return {
    genreId,
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    phraseLengthBars,
    bpm,
    randomness,
    energyCurve,
    ...(seed ? { seed } : {}),
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Builds the post-generation summary report dialog. */
function buildSummaryHtml(summary: SummaryReport): string {
  const rows = summary.sections
    .map(
      (s, i) =>
        `<tr><td>${String(i + 1).padStart(2, "0")}</td><td>${escapeHtml(
          s.name,
        )}</td><td class="num">${s.lengthBars}</td><td class="num">${s.startBar}</td></tr>`,
    )
    .join("");
  const roster = summary.activeTrackRoster.map(escapeHtml).join(", ");
  const surprises =
    summary.surpriseEvents.length > 0
      ? summary.surpriseEvents.map(escapeHtml).join(", ")
      : "none";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" />
<style>
:root{--bg:hsl(0,0%,21%);--fg:hsl(0,0%,71%);--dim:hsl(0,0%,41%);--line:hsl(0,0%,12%);--accent:hsl(31,100%,67%)}
*{box-sizing:border-box;margin:0}
html{background:var(--bg);color:var(--fg);font-family:"AbletonSansSmall",sans-serif;font-size:11.5px}
body{padding:1.25em;display:flex;flex-direction:column;gap:.7em;height:100%;overflow:auto}
h1{color:#fff;font-size:1.3rem}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:.2em .8em}
.meta div span{color:var(--dim)}
table{width:100%;border-collapse:collapse;font-size:1rem}
th,td{text-align:left;padding:.2em .3em;border-bottom:1px solid var(--line)}
th{color:var(--dim);font-weight:500}
.num{text-align:right;font-variant-numeric:tabular-nums}
.buttons{display:flex;justify-content:flex-end;margin-top:.4em}
button{background:hsl(0,0%,16%);color:var(--fg);border:1px solid hsl(0,0%,7%);height:24px;padding:0 1.2em;border-radius:12px;cursor:pointer}
button:active{color:hsl(0,0%,7%);background:var(--accent)}
</style>
<script>
function done(){var m={method:"close_and_send",params:["{}"]};
if(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.live)window.webkit.messageHandlers.live.postMessage(m);
else if(window.chrome&&window.chrome.webview)window.chrome.webview.postMessage(m);}
document.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key==="Escape")done();});
</script></head><body>
<h1>Tapeline - done</h1>
<div class="meta">
<div><span>Genre</span> ${escapeHtml(summary.genreName)}</div>
<div><span>Recipe</span> ${escapeHtml(summary.recipeName)}</div>
<div><span>Tempo</span> ${summary.bpm} BPM</div>
<div><span>Duration</span> ${summary.durationSeconds} sec</div>
<div><span>Total</span> ${summary.totalBars} bars</div>
<div><span>Phrase</span> ${summary.phraseLengthBars} bars</div>
<div><span>Energy</span> ${escapeHtml(summary.energyCurve)}</div>
<div><span>Randomness</span> ${summary.randomness} / 100</div>
<div><span>Seed</span> ${escapeHtml(summary.seed)}</div>
<div><span>Tracks</span> ${summary.trackCount}</div>
<div><span>Clips</span> ${summary.clipCount}</div>
<div><span>Timers</span> ${summary.timerEventCount}</div>
<div><span>Locators</span> ${summary.cueMarkerCount}</div>
<div><span>Roster</span> ${roster}</div>
<div><span>Surprises</span> ${surprises}</div>
</div>
<table>
<thead><tr><th>#</th><th>Section</th><th class="num">Bars</th><th class="num">Start</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<div class="buttons"><button onclick="done()">Close</button></div>
</body></html>`;
}

// The Extension Host calls `activate` once when the extension loads.
export function activate(activation: ActivationContext) {
  const context = initialize(activation, "1.0.0");

  // Sanity line so a successful load is visible in ExtensionHost.txt.
  const song = context.application.song;
  console.log(
    `[tapeline] activated. Tempo ${song.tempo} bpm, ${song.tracks.length} tracks.`,
  );

  context.commands.registerCommand(COMMAND_ID, () => {
    // The right-clicked track's handle is delivered as the first arg, but
    // Tapeline builds a whole-set scaffold, so we don't act on it.
    void (async () => {
      const raw = await context.ui.showModalDialog(dataUrl(dialogHtml), 360, 540);
      const params = parseParams(raw);
      if (!params) return; // cancelled or invalid

      const set = generateSet(params);
      await applyToLive(context, set);

      await context.ui.showModalDialog(dataUrl(buildSummaryHtml(set.summary)), 460, 560);
    })().catch((e: unknown) => console.error("[tapeline]", e));
  });

  // Trigger from a track header. Registering on both track types means the
  // action appears whichever kind of track the user right-clicks.
  (["MidiTrack", "AudioTrack"] as const).forEach((scope) => {
    context.ui
      .registerContextMenuAction(scope, MENU_TITLE, COMMAND_ID)
      .catch((e: unknown) =>
        console.error(`[tapeline] menu registration failed (${scope})`, e),
      );
  });
}
