// @ts-check
// Builds every logo asset from ONE file in src/assets/logo/source/:
//   logo.svg  (best: stays sharp at any size)   or   logo.png  (transparent background)
//
// Outputs (src/assets/logo/), all regenerated on every build:
//   arja-logo.svg|png        header and mobile menu
//   arja-logo-white.svg|png  black footer: the mark keeps its colours, the words turn white
//   favicon.png              browser tab (64 px)
//   apple-touch-icon.png     phone home screen (180 px)
//   ../images/og/og-default.png  share preview (1200x630)
//   src/_data/logo.json      file names and proportions, read by the templates
//
// To change the logo: replace the file in source/ (keep the name logo.svg or logo.png) and rebuild.
import sharp from "sharp";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, writeFile, rm, access } from "node:fs/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "src/assets/logo");
const sourceDir = join(dir, "source");
const exists = (/** @type {string} */ p) => access(p).then(() => true, () => false);

/** Stop the build with a plain-language message. */
function fail(/** @type {string} */ message) {
  console.error(`\n[logo] ${message}\n`);
  process.exit(1);
}

const svgPath = join(sourceDir, "logo.svg");
const pngPath = join(sourceDir, "logo.png");
const kind = (await exists(svgPath)) ? "svg" : (await exists(pngPath)) ? "png" : null;
if (!kind) fail("No logo found. Put your logo in src/assets/logo/source/ as logo.svg (best) or logo.png.");

// ---- Load the source ------------------------------------------------------------
let svgText = "";
/** viewBox [x, y, w, h] for SVG; [0, 0, w, h] in pixels for PNG */
let vb = [0, 0, 0, 0];
let renderBase = 0; // the width the renderer treats as 72 dpi
if (kind === "svg") {
  svgText = await readFile(svgPath, "utf8");
  const rootTag = svgText.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  if (!rootTag) fail("logo.svg doesn't look like an SVG file. Export it again from your design tool.");
  const attr = (/** @type {string} */ name) => rootTag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]+)"`, "i"))?.[1];
  const w = parseFloat(attr("width") ?? "");
  const h = parseFloat(attr("height") ?? "");
  const box = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
  vb = box && box.length === 4 ? box : [0, 0, w, h];
  if (!(vb[2] > 0 && vb[3] > 0)) fail("logo.svg needs a viewBox (or width and height). Export it again with 'viewBox' turned on.");
  if (/<(image)\b/i.test(svgText)) console.warn("[logo] Note: logo.svg contains an embedded picture, not just shapes. It may look soft when enlarged.");
  renderBase = w > 0 ? w : vb[2];
} else {
  const meta = await sharp(pngPath).metadata();
  vb = [0, 0, meta.width ?? 0, meta.height ?? 0];
}

/** Raster of the whole logo at a given pixel width (RGBA). */
async function raster(/** @type {number} */ width) {
  if (kind === "svg") {
    const density = Math.min(4000, (72 * width) / renderBase);
    return sharp(Buffer.from(svgText), { density }).resize({ width }).ensureAlpha();
  }
  return sharp(pngPath).resize({ width, kernel: "lanczos3" }).ensureAlpha();
}

// ---- Measure: edges, main colour, transparency, and where the mark ends ----------
const MEASURE_W = Math.max(400, Math.min(1600, Math.round(vb[2] * (kind === "svg" ? 2 : 1))));
const { data, info } = await (await raster(MEASURE_W)).raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const unit = vb[2] / W; // source units per measured pixel

let x0 = W, x1 = -1, y0 = H, y1 = -1, clear = 0;
const colInk = new Array(W).fill(0);
/** @type {Map<string, number>} */
const colours = new Map();
/** @type {Map<string, number[]>} */
const sums = new Map();
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const a = data[i + 3];
    if (a < 10) { clear++; continue; }
    if (a > 40) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      colInk[x]++;
    }
    if (a > 230) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r + g + b > 700 || r + g + b < 40) continue; // ignore white and black when finding the brand colour
      const key = [r, g, b].map((v) => Math.round(v / 8) * 8).join(",");
      const sum = sums.get(key) ?? [0, 0, 0];
      sums.set(key, [sum[0] + r, sum[1] + g, sum[2] + b]);
      colours.set(key, (colours.get(key) ?? 0) + 1);
    }
  }
}
if (x1 < 0) fail("The logo file is empty (fully transparent).");
if (clear / (W * H) < 0.02) {
  fail("The logo has a solid background. Export it with a transparent background (SVG, or PNG with transparency) and rebuild.");
}
const top = [...colours.entries()].sort((a, b) => b[1] - a[1])[0];
// The exact colour: the average of the real pixels in the most common colour group.
const ink = top ? (sums.get(top[0]) ?? [0, 0, 0]).map((v) => Math.round(v / top[1])) : [32, 88, 0];
const hex = `#${ink.map((v) => Math.min(255, v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

// The mark is on the left; the words start after the widest empty gap in the middle band.
let split = -1, bestRun = 0;
for (let x = Math.round(W * 0.15), run = 0; x < W * 0.65; x++) {
  run = colInk[x] === 0 ? run + 1 : 0;
  if (run > bestRun) { bestRun = run; split = x - Math.floor(run / 2); }
}
const hasSplit = bestRun >= Math.max(2, W * 0.005);
if (!hasSplit) console.warn("[logo] Note: couldn't find a gap between the mark and the words. The footer logo will be all white, and the icon uses the left end of the logo.");
let markRight = hasSplit ? split : Math.min(x1, x0 + (y1 - y0));
while (markRight > x0 && colInk[markRight] === 0) markRight--;

// Trimmed box in source units, with a hair of padding so anti-aliased edges survive.
const pad = unit;
const trim = [vb[0] + x0 * unit - pad, vb[1] + y0 * unit - pad, (x1 - x0 + 1) * unit + pad * 2, (y1 - y0 + 1) * unit + pad * 2];
const ratio = trim[2] / trim[3];
const splitUnits = vb[0] + (hasSplit ? split : x1 + 1) * unit;

// Clear out the other format's files so old logos never linger.
for (const f of ["arja-logo", "arja-logo-white"]) {
  await rm(join(dir, `${f}.${kind === "svg" ? "png" : "svg"}`), { force: true });
}

// ---- Header and footer ------------------------------------------------------------
if (kind === "svg") {
  const inner = svgText.replace(/^[\s\S]*?<svg\b[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
  const vbStr = trim.map((n) => +n.toFixed(3)).join(" ");
  const open = (/** @type {string} */ extra = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbStr}" width="${+trim[2].toFixed(2)}" height="${+trim[3].toFixed(2)}" fill="none"${extra}>`;
  await writeFile(join(dir, "arja-logo.svg"), `${open()}${inner}</svg>\n`);

  // Footer: the same drawing twice, clipped at the gap; the right half runs through a filter that paints it white.
  const L = `<rect x="${trim[0]}" y="${trim[1]}" width="${splitUnits - trim[0]}" height="${trim[3]}"/>`;
  const R = `<rect x="${splitUnits}" y="${trim[1]}" width="${trim[0] + trim[2] - splitUnits}" height="${trim[3]}"/>`;
  const footer =
    `${open()}<defs><filter id="to-white" x="0" y="0" width="1" height="1" filterUnits="objectBoundingBox"><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>` +
    `<clipPath id="mark-side">${hasSplit ? L : "<rect width=\"0\" height=\"0\"/>"}</clipPath><clipPath id="word-side">${hasSplit ? R : `<rect x="${trim[0]}" y="${trim[1]}" width="${trim[2]}" height="${trim[3]}"/>`}</clipPath></defs>` +
    `<g clip-path="url(#mark-side)">${inner}</g><g clip-path="url(#word-side)"><g filter="url(#to-white)">${inner}</g></g></svg>\n`;
  await writeFile(join(dir, "arja-logo-white.svg"), footer);
} else {
  // PNG: render at 4x. A single-colour logo gets smooth, crisp edges; a multi-colour one is enlarged as is.
  const SCALE = 4;
  const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  const w = box.width * SCALE, h = box.height * SCALE;
  let near = 0, opaque = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 230) continue;
    opaque++;
    if (Math.abs(data[i] - ink[0]) + Math.abs(data[i + 1] - ink[1]) + Math.abs(data[i + 2] - ink[2]) < 60) near++;
  }
  const singleColour = near / Math.max(1, opaque) > 0.95;
  const rgba = await sharp(pngPath).extract(box).ensureAlpha().resize(w, h, { kernel: "lanczos3" }).raw().toBuffer();
  const paint = (/** @type {boolean} */ whiteWords) => {
    const out = Buffer.from(rgba);
    for (let p = 0; p < w * h; p++) {
      const sx = box.left + (p % w) / SCALE;
      if (singleColour) {
        const a = rgba[p * 4 + 3] / 255;
        out[p * 4 + 3] = Math.round(Math.min(1, Math.max(0, (a - 0.5) * 2.6 + 0.5)) * 255);
        out[p * 4] = ink[0]; out[p * 4 + 1] = ink[1]; out[p * 4 + 2] = ink[2];
      }
      if (whiteWords && (!hasSplit || sx >= split)) { out[p * 4] = 255; out[p * 4 + 1] = 255; out[p * 4 + 2] = 255; }
    }
    return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9, palette: true });
  };
  await paint(false).toFile(join(dir, "arja-logo.png"));
  await paint(true).toFile(join(dir, "arja-logo-white.png"));
}

// ---- Icons: the mark on a rounded square in the logo's colour -------------------------
const BIG = 4;
const big = await (await raster(W * BIG)).raw().toBuffer({ resolveWithObject: true });
const markBox = { left: x0 * BIG, top: y0 * BIG, width: (markRight - x0 + 1) * BIG, height: (y1 - y0 + 1) * BIG };
const markRaw = await sharp(big.data, { raw: { width: big.info.width, height: big.info.height, channels: 4 } }).extract(markBox).raw().toBuffer();
let covered = 0;
for (let i = 3; i < markRaw.length; i += 4) if (markRaw[i] > 200) covered++;
const boxed = covered / (markBox.width * markBox.height) > 0.8; // the mark is a filled shape (like a coloured square)
if (!boxed) for (let i = 0; i < markRaw.length; i += 4) { markRaw[i] = 255; markRaw[i + 1] = 255; markRaw[i + 2] = 255; }
const markPng = await sharp(markRaw, { raw: { width: markBox.width, height: markBox.height, channels: 4 } }).png().toBuffer();

async function icon(/** @type {number} */ size) {
  const inset = boxed ? 0 : Math.round(size * 0.16);
  const fitted = await sharp(markPng).resize(size - inset * 2, size - inset * 2, { fit: "inside", kernel: "lanczos3" }).png().toBuffer();
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${Math.round(size * 0.2)}" fill="${hex}"/></svg>`);
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${Math.round(size * 0.2)}" fill="#fff"/></svg>`);
  return sharp(bg).composite([{ input: fitted, gravity: "center" }, { input: mask, blend: "dest-in" }]).png();
}
await (await icon(64)).toFile(join(dir, "favicon.png"));
await (await icon(180)).toFile(join(dir, "apple-touch-icon.png"));

// ---- Share image -----------------------------------------------------------------------
const ogDir = join(root, "src/assets/images/og");
await mkdir(ogDir, { recursive: true });
const ogLogoW = Math.round(Math.min(620, 200 * ratio));
const headerFile = join(dir, `arja-logo.${kind}`);
const ogLogo = kind === "svg"
  ? await sharp(await readFile(headerFile), { density: Math.min(4000, (72 * ogLogoW) / trim[2]) }).resize({ width: ogLogoW }).png().toBuffer()
  : await sharp(headerFile).resize({ width: ogLogoW }).png().toBuffer();
const ogText = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="#ffffff"/>
  <rect x="0" y="590" width="1200" height="40" fill="${hex}"/>
  <text x="120" y="440" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="38" fill="#0A0A0A" font-weight="600">AMFI-registered mutual fund distributor</text>
  <text x="120" y="494" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="34" fill="#4A4F47">ARN 34180, Kanpur. Registered since 2005.</text>
</svg>`);
await sharp(ogText).composite([{ input: ogLogo, left: 120, top: Math.max(60, 360 - Math.round(ogLogoW / ratio)) }]).png().toFile(join(ogDir, "og-default.png"));

// ---- Tell the templates what to use ---------------------------------------------------------
const logoData = {
  _note: "Written by scripts/build-logo.js. Don't edit; replace the file in src/assets/logo/source/ instead.",
  header: `assets/logo/arja-logo.${kind}`,
  footer: `assets/logo/arja-logo-white.${kind}`,
  favicon: "assets/logo/favicon.png",
  ratio: +ratio.toFixed(4),
  colour: hex,
};
await writeFile(join(root, "src/_data/logo.json"), `${JSON.stringify(logoData, null, 2)}\n`);

console.log(
  `[logo] ${kind.toUpperCase()} source, colour ${hex}, proportions ${ratio.toFixed(2)}:1, ` +
    `${hasSplit ? "mark and words separated" : "no mark/word gap found"}, ${boxed ? "boxed mark" : "open mark"}; all logo files written`,
);
