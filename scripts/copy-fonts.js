// @ts-check
// Copies the self-hosted WOFF2 font files from node_modules into src/assets/fonts.
// Only the weights the site actually uses are copied.
import { copyFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "src/assets/fonts");

/** @type {Array<[pkg: string, file: string]>} */
const files = [
  ["inter", "inter-latin-400-normal.woff2"],
  ["inter", "inter-latin-500-normal.woff2"],
  ["inter", "inter-latin-600-normal.woff2"],
  ["inter", "inter-latin-ext-400-normal.woff2"],
  ["inter", "inter-latin-ext-600-normal.woff2"],
  ["poppins", "poppins-latin-600-normal.woff2"],
  ["poppins", "poppins-latin-700-normal.woff2"],
  ["poppins", "poppins-latin-ext-600-normal.woff2"],
  ["poppins", "poppins-latin-ext-700-normal.woff2"],
];

await mkdir(out, { recursive: true });
for (const [pkg, file] of files) {
  await copyFile(join(root, "node_modules/@fontsource", pkg, "files", file), join(out, file));
}
console.log(`[fonts] copied ${files.length} files to src/assets/fonts`);
