// @ts-check
// Converts the original photos in src/assets/images/source into WebP files
// (2-3 sizes each) in src/assets/images/generated. Colour grading is done here,
// once, instead of with runtime CSS filters.
//
// To swap a photo: drop a new file over the same name in images/source and rebuild.
import sharp from "sharp";
import { mkdir, stat, readdir, readFile, writeFile } from "node:fs/promises";
import { join, dirname, parse } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "src/assets/images/source");
const outDir = join(root, "src/assets/images/generated");

/**
 * @typedef {object} Job
 * @property {string} name          source file name without extension
 * @property {number[]} widths      output widths (never larger than the source)
 * @property {number} [quality]     WebP quality
 * @property {(img: sharp.Sharp) => sharp.Sharp} [grade]  optional colour grade
 * @property {(data: Buffer, info: {width:number, height:number, channels:number}) => void} [pixels]
 *                                  optional per-pixel edit, after grade, at the original's size
 * @property {number} [upscale]     enlarge a small original by this factor first (Lanczos, then
 *                                  light noise smoothing and sharpening), so sharp screens get detail
 * @property {{left:number, top:number, width:number, height:number}} [crop]
 */

/**
 * Darken only strongly coloured pixels, in proportion to how colourful they are. Greys (chroma
 * below `from`) are left exactly as they are, so black-and-white parts of a photo stay untouched.
 */
function deepenColour(/** @type {Buffer} */ data, /** @type {number} */ channels, { from = 32, to = 115, darken = 0.18 } = {}) {
  for (let i = 0; i < data.length; i += channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const t = Math.min(1, Math.max(0, (Math.max(r, g, b) - Math.min(r, g, b) - from) / (to - from)));
    if (t === 0) continue;
    const f = 1 - darken * t;
    data[i] = r * f;
    data[i + 1] = g * f;
    data[i + 2] = b * f;
  }
}

const smoothstep = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Warm skin tones by brightness (0-255): deep brown shadows to light, warm highlights. */
const SKIN = [[0, [28, 16, 12]], [60, [94, 56, 38]], [130, [170, 112, 78]], [190, [222, 166, 128]], [235, [246, 212, 186]], [255, [252, 234, 220]]];

/**
 * Colour the black-and-white parts of a photo with skin tones that follow their light and shade
 * (a gradient map on brightness). Only grey pixels change; coloured ones are left alone. `keep`
 * is an area to leave grey (a jar), given as straight sides, a top and a base that curves down
 * to `base + sag` in the middle.
 * @param {Buffer} data
 * @param {{width:number, height:number, channels:number}} info
 * @param {{keep: {x0:number, x1:number, top:number, base:number, sag:number}, amount?: number}} opts
 */
function colourSkin(data, { width, height, channels }, { keep, amount = 0.9 }) {
  const tone = (/** @type {number} */ l) => {
    for (let k = 1; k < SKIN.length; k++) {
      const [l1, c1] = SKIN[k];
      if (l > l1 && k < SKIN.length - 1) continue;
      const [l0, c0] = SKIN[k - 1];
      const t = Math.min(1, (l - l0) / (l1 - l0));
      return c0.map((v, j) => v + (c1[j] - v) * t);
    }
    return SKIN[SKIN.length - 1][1];
  };
  const cx = (keep.x0 + keep.x1) / 2, half = (keep.x1 - keep.x0) / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const grey = 1 - smoothstep(8, 22, Math.max(r, g, b) - Math.min(r, g, b));
      if (grey === 0) continue;
      const u = Math.min(1, Math.abs(x - cx) / half);
      const bottom = keep.base + keep.sag * Math.sqrt(1 - u * u);
      const inside = smoothstep(-3, 3, Math.min(x - keep.x0, keep.x1 - x, y - keep.top, bottom - y));
      const w = grey * (1 - inside) * amount;
      if (w === 0) continue;
      const c = tone(0.2126 * r + 0.7152 * g + 0.0722 * b);
      data[i] = r + (c[0] - r) * w;
      data[i + 1] = g + (c[1] - g) * w;
      data[i + 2] = b + (c[2] - b) * w;
    }
  }
}

/** @type {Job[]} */
const jobs = [
  // 1. New hero. Bright and already on-palette, used as is.
  { name: "hero-growth", widths: [480, 720, 1024], quality: 70 },

  // 2. SIP jar. Warm orange-brown: pull saturation down and lean it slightly green
  //    so it sits next to the brand green without fighting it.
  {
    name: "sip-jar",
    widths: [420, 640, 832],
    quality: 70,
    grade: (img) =>
      img
        .modulate({ saturation: 0.62, brightness: 1.03 })
        .recomb([
          [0.94, 0.04, 0.02],
          [0.02, 1.0, 0.02],
          [0.02, 0.06, 0.92],
        ]),
  },

  // 5-8. Goal cards. Tiny originals (260 px), kept at native size, never upscaled.
  { name: "goal-education", widths: [260], quality: 82 },
  { name: "goal-retirement", widths: [260], quality: 82 },
  { name: "goal-marriage", widths: [260], quality: 82 },
  // Tax photo is washed out: add contrast and a touch of depth.
  {
    name: "goal-tax",
    widths: [326],
    quality: 82,
    grade: (img) => img.linear(1.18, -24).modulate({ saturation: 0.85 }),
  },

  // 9. "Why invest with us" band: greyscale, darkened; the black-to-green overlay is CSS.
  {
    name: "why-skyline",
    widths: [960, 1920],
    quality: 62,
    grade: (img) => img.greyscale().linear(1.35, -18),
  },

  // 10. Calculators header strip. Trim the pale 96 px strip on the left edge.
  {
    name: "calculators-hero",
    widths: [960, 1600],
    quality: 68,
    crop: { left: 96, top: 0, width: 1824, height: 554 },
  },

  // 11. Mutual Funds header: jar of coins in a hand. The beige and yellow are turned to the brand
  //     greens: a hue shift makes the background pale green (#DFF0CF), then the yellow circle is
  //     deepened to the chart green (#85BF5C). The black-and-white hand is given a warm skin tone;
  //     the jar, label and coins stay as they are (outline measured on the 736 px original).
  //     The original is only 736 px wide, so it is upscaled 2x for sharp and high-DPI screens.
  {
    name: "mf-jar",
    widths: [736, 1104, 1472],
    quality: 86,
    upscale: 2,
    grade: (img) => img.modulate({ hue: 40, brightness: 1.03 }),
    pixels: (data, info) => {
      deepenColour(data, info.channels);
      colourSkin(data, info, { keep: { x0: 258, x1: 458, top: 70, base: 300, sag: 34 } });
    },
  },
];

await mkdir(outDir, { recursive: true });
const sources = await readdir(srcDir);
const scriptTime = (await stat(fileURLToPath(import.meta.url))).mtimeMs;

/** Rebuild only when the output is missing or older than the source (fast dev loop). */
async function isFresh(/** @type {string} */ out, /** @type {number} */ srcTime) {
  try {
    return (await stat(out)).mtimeMs >= srcTime;
  } catch {
    return false;
  }
}

let written = 0;
for (const job of jobs) {
  const file = sources.find((f) => parse(f).name === job.name);
  if (!file) {
    console.warn(`[images] missing source for "${job.name}" in images/source`);
    continue;
  }
  const input = join(srcDir, file);
  // Also rebuild when this script changes (a new grade or size), not only when the photo does.
  const srcTime = Math.max((await stat(input)).mtimeMs, scriptTime);
  const meta = await sharp(input).metadata();
  const baseWidth = job.crop ? job.crop.width : meta.width ?? 0;
  const srcWidth = baseWidth * (job.upscale ?? 1);

  for (const w of job.widths) {
    const width = Math.min(w, srcWidth);
    const out = join(outDir, `${job.name}-${width}.webp`);
    if (await isFresh(out, srcTime)) continue;
    let img = sharp(input);
    if (job.crop) img = img.extract(job.crop);
    if (job.grade) img = job.grade(img);
    if (job.pixels) {
      const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
      job.pixels(data, info);
      img = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    }
    if (job.upscale) {
      const { data, info } = await img
        .resize({ width: srcWidth, kernel: "lanczos3" })
        .median(3)
        .sharpen({ sigma: 1.8, m1: 1.4, m2: 4.5 })
        .raw()
        .toBuffer({ resolveWithObject: true });
      img = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    }
    await img.resize({ width, withoutEnlargement: true }).webp({ quality: job.quality ?? 72, effort: 5 }).toFile(out);
    written++;
  }
}

// ---- Fund house logos (Mutual Funds page) -----------------------------------------------------
// One file per fund house in images/amc-logos, named after it (see SOURCES.md there). Each is
// trimmed of empty margins and saved as one WebP, at most 96 px tall (twice the display size).
// Display sizes go to src/_data/amcLogos.json: every logo gets about the same area, so long
// word marks and square badges look equally weighty, within a LOGO_BOX.
const LOGO_AREA = 3600;
const LOGO_BOX = { width: 136, height: 44 };
const logoDir = join(root, "src/assets/images/amc-logos");
const logoOut = join(outDir, "amc");
await mkdir(logoOut, { recursive: true });
const amcs = JSON.parse(await readFile(join(root, "src/_data/amcs.json"), "utf8"));
const logoFiles = (await readdir(logoDir)).filter((f) => /\.(svg|png|jpe?g|webp|gif)$/i.test(f));
const slugOf = (/** @type {string} */ s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** @type {Record<string, {src: string, width: number, height: number}>} */
const logos = {};
for (const amc of amcs) {
  const slug = slugOf(amc.name);
  const file = logoFiles.find((f) => parse(f).name === slug);
  if (!file) {
    console.warn(`[images] no logo for "${amc.name}" (add ${slug}.svg or .png to images/amc-logos)`);
    continue;
  }
  const input = join(logoDir, file);
  const out = join(logoOut, `${slug}.webp`);
  if (!(await isFresh(out, Math.max((await stat(input)).mtimeMs, scriptTime)))) {
    await sharp(input, { density: 288 })
      .trim({ threshold: 12 })
      .resize({ width: 320, height: 96, fit: "inside" })
      .webp({ quality: 88, effort: 5 })
      .toFile(out);
    written++;
  }
  const { width = 1, height = 1 } = await sharp(out).metadata();
  const ratio = width / height;
  let w = Math.sqrt(LOGO_AREA * ratio);
  let h = w / ratio;
  if (h > LOGO_BOX.height) [h, w] = [LOGO_BOX.height, LOGO_BOX.height * ratio];
  if (w > LOGO_BOX.width) [w, h] = [LOGO_BOX.width, LOGO_BOX.width / ratio];
  logos[amc.name] = { src: `assets/images/amc/${slug}.webp`, width: Math.round(w), height: Math.round(h) };
}
await writeFile(join(root, "src/_data/amcLogos.json"), JSON.stringify(logos, null, 2) + "\n");

console.log(`[images] ${written} WebP file(s) written`);
