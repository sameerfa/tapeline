// index.html for the cue-sheets folder, so every track you've made is one click away.

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * index.html in the cue-sheets folder: every cue sheet, newest first. Built
 * by reading the sheets themselves, so older ones show up too.
 */
export function writeCueSheetIndex(dir: string): string {
  const tag = (html: string, re: RegExp): string => (re.exec(html)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
  const rows = readdirSync(dir)
    .filter((f) => f.endsWith(".html") && f !== "index.html")
    .map((f) => {
      const html = readFileSync(join(dir, f), "utf8");
      return {
        file: f,
        time: statSync(join(dir, f)).mtimeMs,
        title: tag(html, /<h1>Cue sheet · ([\s\S]*?)<\/h1>/),
        meta: tag(html, /<p class="meta">([\s\S]*?)<\/p>/),
      };
    })
    .sort((a, b) => b.time - a.time);
  const date = (ms: number): string => new Date(ms).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const page = `<!doctype html><html><head><meta charset="utf-8"><title>Tapeline cue sheets</title><style>
body{background:#141414;color:#e6e6e6;font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:900px;margin:32px auto;padding:0 20px}
h1{font-size:22px}a{color:#ffb84d;text-decoration:none;font-weight:600}a:hover{text-decoration:underline}
li{padding:10px 0;border-bottom:1px solid #2a2a2a;list-style:none}ul{padding:0}.dim{color:#8a8a8a;font-size:13px}code{user-select:all;color:#ffb84d}
</style></head><body><h1>Tapeline cue sheets (${rows.length})</h1>
<p class="dim">Folder: <code>${escapeHtml(dir)}</code></p><ul>
${rows.map((r) => `<li><a href="${encodeURIComponent(r.file)}">${escapeHtml(r.title || r.file)}</a> <span class="dim">· ${escapeHtml(date(r.time))}</span><br><span class="dim">${escapeHtml(r.meta)}</span></li>`).join("\n")}
</ul></body></html>`;
  const path = join(dir, "index.html");
  writeFileSync(path, page, "utf8");
  return path;
}
