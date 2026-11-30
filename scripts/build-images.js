// @ts-check
// Converts the original photos in src/assets/images/source into WebP files
// (2-3 sizes each) in src/assets/images/generated. Colour grading is done here,
// once, instead of with runtime CSS filters.
//
// To swap a photo: drop a new file over the same name in images/source and rebuild.
import sharp from "sharp";
import { mkdir, stat, readdir } from "node:fs/promises";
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
 * @property {{left:number, top:number, width:number, height:number}} [crop]
 */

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
];

await mkdir(outDir, { recursive: true });
const sources = await readdir(srcDir);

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
  const srcTime = (await stat(input)).mtimeMs;
  const meta = await sharp(input).metadata();
  const srcWidth = job.crop ? job.crop.width : meta.width ?? 0;

  for (const w of job.widths) {
    const width = Math.min(w, srcWidth);
    const out = join(outDir, `${job.name}-${width}.webp`);
    if (await isFresh(out, srcTime)) continue;
    let img = sharp(input);
    if (job.crop) img = img.extract(job.crop);
    if (job.grade) img = job.grade(img);
    await img.resize({ width, withoutEnlargement: true }).webp({ quality: job.quality ?? 72, effort: 5 }).toFile(out);
    written++;
  }
}

console.log(`[images] ${written} WebP file(s) written`);
