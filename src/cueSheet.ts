// The cue sheet: the same plan as the guide lanes, but readable. One page,
// section by section, bar by bar. What you'll already hear is marked as
// such; what needs your hands gets a checkbox that remembers being ticked.

import {
  BEATS_PER_BAR,
  type GeneratedSet,
  type Move,
  type MoveKind,
} from "./types.js";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Moves that need your hands. Everything else is already in the notes. FX
 * hits are notes too: once the FX pads have samples (see the setup steps),
 * every riser and impact plays by itself. Delay throws are covered by their
 * automation line.
 */
const YOUR_JOB: Partial<Record<MoveKind, string>> = {
  "vocal-chop": "chop the voice memo audio by hand",
};

const FX_KINDS: MoveKind[] = ["riser", "impact", "reverse-swell", "tape-stop"];

function clock(bar: number, bpm: number): string {
  const s = Math.round((bar * BEATS_PER_BAR * 60) / bpm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const shortTrack = (name: string): string => (name.includes("·") ? (name.split("·")[1] as string).trim() : name);

type Item = { html: string; job: boolean; id?: string };

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** Live's naming: MIDI 36 = C1. */
const noteName = (n: number): string => `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 2}`;

/** Bar ranges where a role plays, merged across adjacent sections. */
function playsIn(set: GeneratedSet, role: string): string {
  const ranges: { from: number; to: number; names: string[] }[] = [];
  for (const sec of set.sections) {
    if (!sec.roles.includes(role as never)) continue;
    const last = ranges[ranges.length - 1];
    if (last && last.to === sec.startBar) {
      last.to = sec.startBar + sec.lengthBars;
      last.names.push(sec.name);
    } else ranges.push({ from: sec.startBar, to: sec.startBar + sec.lengthBars, names: [sec.name] });
  }
  return ranges.map((r) => `bars ${r.from + 1}-${r.to} (${r.names.join(", ")})`).join(", ");
}

/** One plain step per track: where to drop what. */
function setupStep(set: GeneratedSet, t: GeneratedSet["tracks"][number]): string | null {
  const name = `<b>${esc(t.name)}</b>`;
  if (t.drumPads?.length) {
    const pads = t.drumPads.map((p) => `${noteName(p.note)} ${esc(p.label)}`).join(", ");
    const what = t.role === "fx" ? " Every FX hit in the arrangement then plays by itself." : "";
    return t.drumPads.length === 1
      ? `${name}: drag a ${esc(t.drumPads[0]!.label)} sample onto the ${noteName(t.drumPads[0]!.note)} pad of the Drum Rack (it holds a placeholder called "${esc(t.drumPads[0]!.label)}").${what}`
      : `${name}: drag samples onto the Drum Rack pads <span class="pads">(${pads})</span>. Each pad holds a placeholder hit named after it, so you see what goes where, and your sample replaces it.${what}`;
  }
  if (t.role === "chops") {
    return `${name}: drag a vocal (acapella, voice memo, sample) into the Simpler and switch it to <b>Slice</b> mode. Slices play from C1 up, so any vocal becomes the chop pattern.`;
  }
  if (t.kind === "audio" && t.role === "vocal" && set.dj) {
    const span = (pred: (id: string) => boolean): string => set.sections
      .filter((sec) => pred(sec.id) && sec.roles.includes("vocal"))
      .map((sec) => `bars ${sec.startBar + 1}-${sec.startBar + sec.lengthBars} (${esc(sec.name)})`).join(", ");
    const verses = span((id) => id.startsWith("verse"));
    const hooks = span((id) => id.startsWith("hook"));
    return `${name}: ${verses ? `record your verses at ${verses}: the mids are kept clear for you. ` : ""}${hooks ? `Then the hook at ${hooks}: one 2-bar line over the chop rhythm, the same words every time. That repetition is what people sing back. ` : ""}Crowd gaps on bar 8 of every hook leave you two beats for a shout.`;
  }
  if (t.kind === "audio") {
    const where = playsIn(set, t.role);
    return `${name}: drag your ${t.role === "field" ? "field recording (park, fountain, city walk)" : "voice memo or vocal"} onto the track at bar ${(set.sections.find((s) => s.roles.includes(t.role))?.startBar ?? 0) + 1}. It's meant for ${where || "wherever you like"}. Loop or stretch it to cover that.`;
  }
  return null; // synth tracks are grouped into one step, see synthStep()
}

/** One step for all synth tracks, so it doesn't repeat itself. */
function synthStep(set: GeneratedSet): string | null {
  const synths = set.tracks.filter((t) => !t.drumPads?.length && t.kind === "midi" && t.role !== "chops");
  if (synths.length === 0) return null;
  const names = synths.map((t) => `<b>${esc(t.name)}</b>`).join(", ");
  if (synths.every((t) => !t.instrument)) {
    return `${names}: drop your synths (Serum, Diva...) on these tracks. They land in front of the effects Tapeline set up, and the notes are already there.`;
  }
  const playing = synths.map((t) => `${esc(t.name)} on ${esc(t.instrument ?? "nothing yet")}`).join(", ");
  return `${names}: they play on Live's synths (${playing}). To use your own, drop it on the track: Live swaps the instrument and keeps the effects after it.`;
}

/** `firstSteps` go to the top of the setup steps (e.g. "set Live's scale to ..."). */
export function buildCueSheetHtml(
  set: GeneratedSet,
  firstSteps: string[] = [],
  samples: { track: string; label: string; path: string }[] = [],
): string {
  const s = set.summary;
  const hasFx = set.band.includes("fx");
  const mix = new Map(set.mixNotes.map((m) => [set.sections[m.sectionIndex]?.startBar ?? -1, m.text]));
  const markers = set.cueMarkers.filter((m) => !set.sections.some((sec) => sec.startBar === m.bar && m.name.startsWith(String(sec.index + 1).padStart(2, "0"))));

  const checkbox = (id: string, label: string): string =>
    `<label class="job"><input type="checkbox" data-id="${esc(id)}"><span>${label}</span></label>`;

  const moveItem = (m: Move): Item => {
    const job = YOUR_JOB[m.kind];
    const who = `<span class="who">${esc(m.influence)}</span>`;
    if (job) {
      return { job: true, id: `m-${m.bar}-${m.kind}`, html: checkbox(`m-${m.bar}-${m.kind}`, `<b>${esc(m.label)}</b>: ${esc(job)} ${who}`) };
    }
    const fx = FX_KINDS.includes(m.kind);
    if (m.kind === "delay-throw") {
      return { job: false, html: `<div class="heard"><span class="tag jobtag">see below</span>${esc(m.label)} ${who}</div>` };
    }
    const tag = fx ? (hasFx ? "FX pad" : "no FX track") : "in the notes";
    return { job: false, html: `<div class="heard"><span class="tag">${tag}</span>${esc(m.label)} ${who}</div>` };
  };

  const dj = set.dj;
  const clockAt = (bar: number): string => clock(bar, s.bpm);
  const djBox = dj ? `<div class="start dj"><h3>For DJs</h3><ul>
<li><b>${s.bpm} BPM · ${esc(dj.camelot)}</b> (${esc(dj.keyName)}). Bar 1 opens on the kick, so the beatgrid locks on the first beat.</li>
<li><b>Mix in:</b> bars 1-${dj.introDrumBars} are drums only.</li>
<li><b>Drops:</b> ${dj.drops.map((b) => `bar ${b + 1} (${clockAt(b)})`).join(", ")}. Every section starts on an 8-bar line, the first drop on a 32: count in 16s and you can't get lost.</li>
<li><b>Mix out:</b> the last ${dj.outroDrumBars} bars are drums only, at full level, no fade.</li>
<li>${checkbox("dj-export", `<b>Bounce and send:</b> 24-bit WAV, the whole track from bar 1, named <span class="seed">${esc(dj.fileName)}</span> so BPM and key show before they load it.`)}</li>
</ul></div>` : "";

  const setupSteps = [
    ...firstSteps.map(esc),
    `Delete Live's empty default tracks (1 MIDI, 2 MIDI, 3 Audio, 4 Audio) if they're in the set`,
    ...set.tracks.filter((t) => t.drumPads?.length && t.role !== "fx").map((t) => setupStep(set, t)).filter((x): x is string => x !== null),
    ...(set.tracks.some((t) => t.drumPads?.length && t.role !== "fx")
      ? [`Faster: drop one whole kit preset on each drum track instead. The pads follow the standard layout (C1 kick, D1 snare, F#1 hat...).`]
      : []),
    ...[synthStep(set)].filter((x): x is string => x !== null),
    ...set.tracks.filter((t) => !t.drumPads?.length || t.role === "fx").map((t) => setupStep(set, t)).filter((x): x is string => x !== null),
    `Launch the <b>JAM</b> scene in Session view and tweak sounds until the loop feels right`,
  ];

  const sectionsHtml = set.sections.map((sec) => {
    const end = sec.startBar + sec.lengthBars;
    const byBar = new Map<number, Item[]>();
    const add = (bar: number, item: Item): void => {
      const list = byBar.get(bar) ?? [];
      list.push(item);
      byBar.set(bar, list);
    };
    for (const m of set.moves) if (m.bar >= sec.startBar && m.bar < end) add(m.bar, moveItem(m));
    for (const a of set.automation) {
      if (a.startBar < sec.startBar || a.startBar >= end) continue;
      const id = `a-${a.startBar}-${a.trackName}-${a.target}`;
      const span = a.lengthBars > 1 ? `bars ${a.startBar + 1}-${a.startBar + a.lengthBars}` : `bar ${a.startBar + 1}`;
      add(a.startBar, {
        job: true,
        id,
        html: checkbox(id, `Draw on <b>${esc(shortTrack(a.trackName))}</b> → ${esc(a.target)}: ${esc(a.shape)} <span class="span">${span}</span>`),
      });
    }
    for (const m of markers) if (m.bar >= sec.startBar && m.bar < end) {
      add(m.bar, { job: false, html: `<div class="marker">◆ ${esc(m.name)}</div>` });
    }
    const rows = [...byBar.entries()].sort((a, b) => a[0] - b[0]).map(([bar, items]) => {
      const jobs = items.some((i) => i.job) ? " has-job" : "";
      return `<div class="row${jobs}"><div class="when"><b>bar ${bar + 1}</b><span>${clock(bar, set.bpm)}</span></div><div class="what">${items.map((i) => i.html).join("")}</div></div>`;
    }).join("");
    // Mix hints are jobs too: one checkbox per hint.
    const mixParts = (mix.get(sec.startBar) ?? "").split(" · ").map((t) => t.trim()).filter(Boolean);
    const mixHtml = mixParts.length
      ? `<div class="mix"><span class="tag mixtag">mix</span><div class="mixjobs">${mixParts
          .map((t, i) => checkbox(`mix-${sec.index}-${i}`, esc(t)))
          .join("")}</div></div>`
      : "";
    return `<section>
<header><div class="num">${String(sec.index + 1).padStart(2, "0")}</div><div>
<h2>${esc(sec.name)}${sec.id === "moment" || sec.drop ? " ★" : ""}</h2>
<p class="mood">${esc(sec.mood)}</p>
<p class="range">bars ${sec.startBar + 1}-${end} · ${clock(sec.startBar, set.bpm)}-${clock(end, set.bpm)} · ${sec.lengthBars} bars · playing: ${esc(sec.roles.map((r) => set.tracks.find((t) => t.role === r)?.name ?? r).join(", "))}</p>
</div></header>
${mixHtml}
${rows || `<p class="quiet">Nothing to do here. Listen.</p>`}
</section>`;
  }).join("");

  const broke = s.libertiesTaken.length ? s.libertiesTaken.map(esc).join(" · ") : "none, it played it straight";
  const storageKey = `tapeline-cues-${s.seed}`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cue sheet · ${esc(s.seed)}</title>
<style>
:root{--bg:#1e1e1e;--panel:#262626;--line:#333;--fg:#d6d6d6;--dim:#8a8a8a;--accent:#ffb454;--job:#ff9f0a;--heard:#5ac8fa;--mix:#a0a0a0}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:28px 20px 80px;max-width:900px;margin:0 auto}
h1{font-size:22px;color:#fff;letter-spacing:.01em}
.meta{color:var(--dim);margin:6px 0 2px}
.meta b{color:var(--fg);font-weight:600}
.seed{color:var(--accent);font-weight:700;user-select:all}
.legend{display:flex;gap:16px;flex-wrap:wrap;margin:14px 0 6px;color:var(--dim);font-size:13px}
.bar{position:sticky;top:0;background:var(--bg);padding:10px 0;z-index:2;display:flex;gap:14px;align-items:center;border-bottom:1px solid var(--line);margin-bottom:8px}
.progress{flex:1;height:6px;background:var(--line);border-radius:3px;overflow:hidden}
.progress i{display:block;height:100%;background:var(--job);width:0}
.bar button{background:var(--panel);color:var(--fg);border:1px solid var(--line);border-radius:12px;padding:4px 12px;font:inherit;cursor:pointer}
.bar button.on{background:var(--job);color:#111;border-color:var(--job)}
.start{background:var(--panel);border-radius:8px;padding:14px 16px;margin:16px 0}
.start h3{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--dim);margin-bottom:8px}
section{border-top:1px solid var(--line);padding:18px 0 6px}
header{display:flex;gap:14px;align-items:flex-start;margin-bottom:10px}
.num{font-size:22px;font-weight:700;color:var(--dim);min-width:34px}
h2{font-size:18px;color:#fff}
.mood{color:var(--fg);font-style:italic}
.range{color:var(--dim);font-size:12.5px;margin-top:2px}
.row{display:grid;grid-template-columns:92px 1fr;gap:10px;padding:7px 0;border-bottom:1px dashed #2c2c2c}
.when b{display:block;color:#fff}
.when span{color:var(--dim);font-size:12px;font-variant-numeric:tabular-nums}
.what{display:flex;flex-direction:column;gap:5px}
.tag{display:inline-block;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;padding:1px 6px;border-radius:4px;margin-right:8px;background:#203845;color:var(--heard);vertical-align:1px}
.mixtag{background:#333;color:var(--mix)}
.jobtag{background:#3a2a10;color:var(--job)}
.heard{color:#b9c6cc}
.mix{display:flex;gap:4px;align-items:flex-start;margin:0 0 8px 48px;font-size:13px}
.mix .mixtag{margin-top:3px}
.mixjobs{display:flex;flex-direction:column;gap:4px}
.marker{color:var(--accent);font-weight:600}
.who{color:var(--dim);font-size:12px;margin-left:4px}
.span{color:var(--job);font-size:12px;margin-left:6px;white-space:nowrap}
.job{display:flex;gap:9px;align-items:flex-start;cursor:pointer}
.job input{margin-top:3px;accent-color:var(--job);width:15px;height:15px;flex:none}
.job input:checked+span{color:var(--dim);text-decoration:line-through}
.quiet{color:var(--dim);margin-left:48px}
body.jobs-only .row:not(.has-job),body.jobs-only .heard,body.jobs-only .marker{display:none}
ul,ol{padding-left:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.step{display:inline-block;min-width:20px;color:var(--job);font-weight:700}
.hint{color:var(--dim);font-size:12.5px;margin-top:10px}
.pads{color:var(--dim)}
ul.samples{gap:3px;font-size:13px}
</style></head><body>
<h1>Cue sheet · ${set.title ? `${esc(set.title)} · ` : ""}${esc(s.modeName)} · ${esc(s.journeyName)}</h1>
<p class="meta"><b>${esc(s.keyLabel)}</b> · <b>${s.bpm} BPM</b> · ${s.totalBars} bars · ${esc(s.durationLabel)} · seed <span class="seed">${esc(s.seed)}</span></p>
<p class="meta">Rules this one broke: ${broke}</p>
${set.fromMidi ? `<p class="meta">From your MIDI packs: ${[set.fromMidi.progression && `chords <b>${esc(set.fromMidi.progression)}</b>`, set.fromMidi.bassline && `bass groove <b>${esc(set.fromMidi.bassline)}</b>`].filter(Boolean).join(" · ")}</p>` : ""}
${set.judge ? `<p class="meta">Sounds picked by the LLM judge (${esc(set.judge.model)})${set.judge.why ? `: ${esc(set.judge.why)}` : ""}</p>` : ""}
<div class="legend">
<span><span class="tag">in the notes</span>already playing, just listen for it</span>
<span>☐ your job (automation and mix): tick it off when done</span>
<span>Bar numbers match Live's bar ruler.</span>
</div>
<div class="bar"><div class="progress"><i id="p"></i></div><span id="pc"></span><button id="jobs">Only my jobs</button></div>
${djBox}
<div class="start"><h3>Set up your sounds, step by step</h3><ol>${setupSteps.map((t, i) => `<li>${checkbox(`start-${i}`, `<span class="step">${i + 1}</span>${t}`)}</li>`).join("")}</ol>
${samples.length ? `<h3 style="margin-top:14px">Loaded from your sample library</h3><ul class="samples">${samples.map((x) => `<li><b>${esc(x.track)}</b> · ${esc(x.label)}: <span class="pads">${esc(x.path)}</span></li>`).join("")}</ul>` : ""}
<p class="hint">Every sample track is already wired: drop a sample on a pad or into a Simpler and it plays the notes Tapeline wrote. Effects sit after the sound source, so swapping synths keeps them.</p></div>
${sectionsHtml}
<script>
(function(){
  var key=${JSON.stringify(storageKey)},done={};
  try{done=JSON.parse(localStorage.getItem(key)||"{}")}catch(e){}
  var boxes=[].slice.call(document.querySelectorAll("input[data-id]"));
  function save(){try{localStorage.setItem(key,JSON.stringify(done))}catch(e){}}
  function count(){var n=boxes.filter(function(b){return b.checked}).length;
    document.getElementById("p").style.width=(boxes.length?100*n/boxes.length:0)+"%";
    document.getElementById("pc").textContent=n+" / "+boxes.length+" done";}
  boxes.forEach(function(b){b.checked=!!done[b.dataset.id];
    b.addEventListener("change",function(){done[b.dataset.id]=b.checked;save();count();});});
  var t=document.getElementById("jobs");
  t.addEventListener("click",function(){document.body.classList.toggle("jobs-only");t.classList.toggle("on");});
  count();
})();
</script>
</body></html>`;
}
