// The LLM judge: one call per track, when there's an API key and internet.
// It sees the track (mode, key, BPM, sections and their moods) plus
// shortlists of your samples and MIDI progressions, and picks a kit that
// belongs together, the progression that fits the mood, and a title.
//
// It can't hear anything: it judges by pack, folder and file names, which in
// a sorted library says a lot (same pack = same engineer, same era).
// No key, offline, slow or a bad answer: the rule-based picks stand.

import { type GeneratedSet } from "./types.js";

export type JudgePad = { slot: string; candidates: string[] };
export type JudgeRequest = { set: GeneratedSet; pads: JudgePad[]; progressions: { id: string; name: string }[] };
export type JudgeAnswer = {
  /** slot -> chosen candidate index. */
  pads: Record<string, number>;
  /** Progression id, or undefined to keep the one the seed picked. */
  progression?: string;
  title?: string;
  why?: string;
};

const SYSTEM = `You pick sounds for 5am33r, an electronic artist inspired by Four Tet, Floating Points, Aphex Twin, Paul Kalkbrenner, Stockhausen, Fred again.. and Skrillex. Tapeline, his Ableton extension, already wrote the notes; you choose which of his own samples and chord progressions play them.
You can't hear the files. Judge by pack, folder and file names:
- a kit should sound like one producer picked it: prefer samples from the same or related packs, era and character
- match the track: its mode, tempo, flavour (UK grime, wave, kuthu) and the moods of its sections
- avoid stock-sounding or gimmicky choices when a more characterful one fits
Answer with JSON only, no prose around it.`;

/** The user message: the track and every shortlist, numbered. */
export function buildJudgePrompt(req: JudgeRequest): string {
  const s = req.set;
  const track = {
    mode: s.summary.modeName,
    form: `${s.summary.journeyName}: ${s.summary.journeyDescription}`,
    key: s.key.label,
    bpm: s.bpm,
    groove: s.styleLabel,
    ...(s.flavors ? { flavours: s.flavors } : {}),
    sections: s.sections.map((x) => `${x.name} (${x.lengthBars} bars): ${x.mood}`),
  };
  const pads = Object.fromEntries(req.pads.map((p) => [p.slot, p.candidates.map((c, i) => `${i}: ${c}`)]));
  const lines = [
    `TRACK\n${JSON.stringify(track, null, 1)}`,
    `PADS: pick one candidate index per slot\n${JSON.stringify(pads, null, 1)}`,
  ];
  if (req.progressions.length > 0) {
    lines.push(`PROGRESSIONS from his MIDI packs (optional: null keeps the one already written)\n${req.progressions.map((p) => `${p.id} :: ${p.name}`).join("\n")}`);
  }
  lines.push(`Reply exactly as: {"pads": {"<slot>": <index>, ...}, "progression": "<id before ::>" or null, "title": "<2-4 word track title, no artist names>", "why": "<one sentence on the kit>"}`);
  return lines.join("\n\n");
}

/** Reads the model's reply. Anything out of range is dropped, not guessed. */
export function parseJudgeAnswer(text: string, req: JudgeRequest): JudgeAnswer | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const pads: Record<string, number> = {};
  const given = (r.pads && typeof r.pads === "object" ? r.pads : {}) as Record<string, unknown>;
  for (const p of req.pads) {
    const i = given[p.slot];
    if (typeof i === "number" && Number.isInteger(i) && i >= 0 && i < p.candidates.length) pads[p.slot] = i;
  }
  const prog = typeof r.progression === "string" && req.progressions.some((p) => p.id === r.progression) ? r.progression : undefined;
  const title = typeof r.title === "string" ? r.title.replace(/[^\p{L}\p{N} '&.-]/gu, "").trim().slice(0, 40) : "";
  const why = typeof r.why === "string" ? r.why.trim().slice(0, 300) : "";
  if (Object.keys(pads).length === 0 && !prog && !title) return null;
  return { pads, ...(prog ? { progression: prog } : {}), ...(title ? { title } : {}), ...(why ? { why } : {}) };
}

export type JudgeConfig = { apiKey: string; model: string; timeoutMs?: number };

/** One Messages API call. Null on any failure (offline, timeout, bad key, bad JSON). */
export async function askJudge(req: JudgeRequest, cfg: JudgeConfig): Promise<{ answer: JudgeAnswer | null; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 25000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.model, max_tokens: 1500, system: SYSTEM, messages: [{ role: "user", content: buildJudgePrompt(req) }] }),
    });
    if (!res.ok) return { answer: null, error: `the API said ${res.status}` };
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    const answer = parseJudgeAnswer(text, req);
    return answer ? { answer } : { answer: null, error: "the answer wasn't usable" };
  } catch {
    return { answer: null, error: controller.signal.aborted ? "it took too long" : "no internet connection" };
  } finally {
    clearTimeout(timer);
  }
}
