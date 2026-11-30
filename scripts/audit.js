// @ts-check
// Runs Lighthouse (mobile) on every page of the built site in dist/.
// Usage: npm run build && npm run audit
// Serves dist/ with gzip (like a real host) on a local port, audits each page,
// prints a score table and the failing audits, and saves full reports to reports/lighthouse/.
import { createServer } from "node:http";
import { readFile, readdir, mkdir, writeFile, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const outDir = join(root, "reports/lighthouse");
const PORT = 4173;

const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain",
};

const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = join(dist, url === "/" ? "index.html" : url);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    let body = await readFile(file);
    const type = types[extname(file)] || "application/octet-stream";
    const headers = { "Content-Type": type, "Cache-Control": "public, max-age=31536000" };
    if (/text|javascript|svg|xml/.test(type)) {
      body = gzipSync(body);
      headers["Content-Encoding"] = "gzip";
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }).end(await readFile(join(dist, "404.html")));
  }
});
await new Promise((r) => server.listen(PORT, r));

const pages = (await readdir(dist)).filter((f) => f.endsWith(".html")).sort((a, b) => (a === "index.html" ? -1 : a.localeCompare(b)));
const only = process.argv.slice(2);
const targets = only.length ? pages.filter((p) => only.some((o) => p.includes(o))) : pages;

await mkdir(outDir, { recursive: true });
const chrome = await chromeLauncher.launch({ chromeFlags: ["--headless=new", "--no-sandbox"] });

const rows = [];
const problems = new Map();
for (const page of targets) {
  const result = await lighthouse(`http://localhost:${PORT}/${page}`, {
    port: chrome.port,
    output: "json",
    logLevel: "error",
    onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
  });
  if (!result) continue;
  const lhr = result.lhr;
  await writeFile(join(outDir, page.replace(".html", ".json")), /** @type {string} */ (result.report));
  const score = (/** @type {string} */ id) => Math.round((lhr.categories[id]?.score ?? 0) * 100);
  rows.push({
    page,
    perf: score("performance"),
    a11y: score("accessibility"),
    bp: score("best-practices"),
    seo: score("seo"),
    lcp: lhr.audits["largest-contentful-paint"]?.displayValue,
    cls: lhr.audits["cumulative-layout-shift"]?.displayValue,
  });
  for (const cat of Object.values(lhr.categories)) {
    for (const ref of cat.auditRefs) {
      const a = lhr.audits[ref.id];
      if (!a || a.score === null || a.score >= 0.9 || a.scoreDisplayMode === "informative" || a.scoreDisplayMode === "manual") continue;
      if (cat.id === "performance" && ref.weight === 0 && a.scoreDisplayMode !== "binary") continue;
      const key = `[${cat.id}] ${a.id}: ${a.title}`;
      const items = /** @type {any} */ (a.details)?.items?.slice(0, 3).map((i) => i.node?.snippet || i.url || i.source?.url || "").filter(Boolean) ?? [];
      if (!problems.has(key)) problems.set(key, { pages: [], items });
      problems.get(key).pages.push(page);
    }
  }
}

await chrome.kill();
server.close();

console.table(rows);
if (problems.size) {
  console.log("\nAudits below 90:");
  for (const [key, { pages, items }] of problems) {
    console.log(`- ${key}\n    pages: ${pages.join(", ")}`);
    for (const i of items) console.log(`    e.g. ${String(i).slice(0, 160)}`);
  }
} else {
  console.log("\nNo audits below 90.");
}
console.log(`\nFull reports: reports/lighthouse/`);
