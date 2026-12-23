import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studioRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(studioRoot, "..", "..");

const sourceFont = path.join(repoRoot, "web", "public", "fonts", "outfit-variable.woff2");
const targetDir = path.join(studioRoot, "public", "fonts");
const targetFont = path.join(targetDir, "outfit-variable.woff2");

if (!fs.existsSync(sourceFont)) {
  throw new Error(`Missing Outfit font at ${sourceFont}`);
}

fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(sourceFont, targetFont);
console.log(`Synced Outfit font -> ${path.relative(studioRoot, targetFont)}`);
