// @ts-check
import { readdir, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import * as esbuild from "esbuild";
import { bundleAsync } from "lightningcss";

const CSS_DIR = "src/assets/css";
const JS_DIR = "src/assets/js";

// Browser targets for lightningcss (major << 16).
const targets = { chrome: 100 << 16, edge: 100 << 16, firefox: 100 << 16, safari: 15 << 16, ios_saf: 15 << 16 };

/** Bundle main.css plus each file in css/pages into dist/assets/css. */
async function buildCss(outDir) {
  const entries = ["main.css", ...(await readdir(join(CSS_DIR, "pages"))).map((f) => `pages/${f}`)];
  await mkdir(join(outDir, "assets/css"), { recursive: true });
  for (const entry of entries) {
    const { code } = await bundleAsync({ filename: join(CSS_DIR, entry), minify: true, targets });
    const name = entry.replace("pages/", "");
    await writeFile(join(outDir, "assets/css", name), code);
  }
}

/** Bundle the JS entry points as classic scripts (IIFE) so the site also works from disk. */
async function buildJs(outDir) {
  await esbuild.build({
    entryPoints: {
      main: join(JS_DIR, "main.js"),
      home: join(JS_DIR, "home.js"),
      calculators: join(JS_DIR, "calculators/index.js"),
      contact: join(JS_DIR, "contact.js"),
      "fund-returns": join(JS_DIR, "fund-returns.js"),
    },
    outdir: join(outDir, "assets/js"),
    bundle: true,
    minify: true,
    format: "iife",
    target: ["chrome100", "firefox100", "safari15"],
    logLevel: "warning",
  });
}

/** List every [PLACEHOLDER] left in the output so none slips through to launch. */
async function reportPlaceholders(outDir) {
  const files = (await readdir(outDir)).filter((f) => f.endsWith(".html"));
  const hits = [];
  for (const f of files) {
    const n = ((await readFile(join(outDir, f), "utf8")).match(/\[PLACEHOLDER/g) || []).length;
    if (n) hits.push(`${f} (${n})`);
  }
  if (hits.length) console.log(`[placeholders] still to replace: ${hits.join(", ")}`);
}

/** @param {import("@11ty/eleventy").UserConfig} config */
export default function (config) {
  const outDir = "dist";

  config.addPassthroughCopy({ "src/assets/fonts": "assets/fonts" });
  config.addPassthroughCopy({ "src/assets/logo/*.{png,svg}": "assets/logo" });
  config.addPassthroughCopy({ "src/assets/images/generated": "assets/images" });
  config.addPassthroughCopy({ "src/assets/images/og": "assets/images/og" });
  config.addPassthroughCopy({ "src/assets/images/patterns": "assets/images/patterns" });
  config.addPassthroughCopy({ "src/robots.txt": "robots.txt" });
  config.addPassthroughCopy({ "src/.htaccess": ".htaccess" }); // Apache settings for the cPanel hosting
  // Fund Returns data. On the hosting, fund-data-job/update_fund_data.py rewrites
  // public_html/fund-data/funds.json every day, so a build never includes it (an upload must not
  // replace or delete it). Only the local preview serves the script's own output as fund-data/.
  if (process.env.ELEVENTY_RUN_MODE === "serve") {
    config.addPassthroughCopy({ "fund-data-job/output": "fund-data" });
  } else {
    // A real build: remove the copy the preview may have left in dist/ (Eleventy never deletes old output).
    config.on("eleventy.before", () => rm(join(outDir, "fund-data"), { recursive: true, force: true }));
  }

  config.addWatchTarget(CSS_DIR);
  config.addWatchTarget(JS_DIR);

  config.on("eleventy.before", async () => {
    await Promise.all([buildCss(outDir), buildJs(outDir)]);
  });
  config.on("eleventy.after", async () => {
    await reportPlaceholders(outDir);
  });

  // ---- Filters ----------------------------------------------------------
  /** 1250000 -> "12,50,000" (Indian digit grouping) */
  config.addFilter("inr", (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(n)));
  /** 1000000 -> "₹10L", 50000 -> "₹50K", 10000000 -> "₹1Cr" (slider scale labels) */
  config.addFilter("inrCompact", (n) => {
    const v = Number(n);
    const trim = (x) => String(Math.round(x * 10) / 10);
    if (v >= 1e7) return `₹${trim(v / 1e7)}Cr`;
    if (v >= 1e5) return `₹${trim(v / 1e5)}L`;
    if (v >= 1e3) return `₹${trim(v / 1e3)}K`;
    return `₹${v}`;
  });
  /** "2005-12-16" -> "16-12-2005" */
  config.addFilter("dmy", (iso) => String(iso).split("-").reverse().join("-"));
  /** "2005-12-16" -> "16 December 2005" */
  config.addFilter("longDate", (iso) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
  );
  /** Whole years since an ISO date, used for "years registered". */
  config.addFilter("yearsSince", (iso) => {
    const from = new Date(`${iso}T00:00:00`);
    const now = new Date();
    let years = now.getFullYear() - from.getFullYear();
    if (now < new Date(now.getFullYear(), from.getMonth(), from.getDate())) years--;
    return years;
  });
  config.addFilter("year", () => new Date().getFullYear());
  /** Is this nav item the current page (or its parent group)? */
  config.addFilter("isCurrent", (href, pageUrl) => {
    const clean = (u) => String(u || "").replace(/^\//, "").replace(/index\.html$/, "");
    return clean(href) === clean(pageUrl);
  });
  /** Does any item in a nav group point at the current page? */
  config.addFilter("anyCurrent", (items, pageUrl) => {
    const clean = (u) => String(u || "").replace(/^\//, "").replace(/index\.html$/, "");
    return (items || []).some((item) => clean(item.href) === clean(pageUrl));
  });
  config.addFilter("json", (value) => JSON.stringify(value));
  /** "Anant Maurya" -> "AM" */
  config.addFilter("initials", (name) =>
    String(name).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(),
  );

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: outDir },
    templateFormats: ["njk", "11ty.js"],
    htmlTemplateEngine: "njk",
  };
}
