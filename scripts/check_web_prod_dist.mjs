#!/usr/bin/env node
/**
 * Guard against accidentally deploying an OSS fallback web build (without plus/web/)
 * to production or preview on Cloudflare Workers.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const distDir = path.join(repoRoot, "web", "dist");
const indexHtml = path.join(distDir, "index.html");
const assetsDir = path.join(distDir, "assets");

const FORBIDDEN_MARKERS = [
  "aren't included in this open-source build",
  "isPluginInstalled:!1",
  "isPluginInstalled: false",
];

function fail(msg) {
  console.error(`ERROR [check_web_prod_dist]: ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(indexHtml)) {
  fail(`Missing ${indexHtml}. Run "cd web && npm run build:prod" first.`);
}
if (!fs.existsSync(assetsDir)) {
  fail(`Missing ${assetsDir}. Run "cd web && npm run build:prod" first.`);
}

const jsFiles = fs.readdirSync(assetsDir).filter((name) => name.endsWith(".js"));
if (jsFiles.length === 0) {
  fail(`No JavaScript bundles found in ${assetsDir}.`);
}

let totalBytes = 0;
let mainBundle = "";
for (const file of jsFiles) {
  const fullPath = path.join(assetsDir, file);
  const content = fs.readFileSync(fullPath, "utf8");
  const size = Buffer.byteLength(content, "utf8");
  totalBytes += size;
  if (file.startsWith("index-")) mainBundle = `${file} (${(size / 1024).toFixed(1)} KiB)`;
  for (const marker of FORBIDDEN_MARKERS) {
    if (content.includes(marker)) {
      fail(
        `Bundle ${file} contains OSS fallback marker "${marker}". ` +
          `Rebuild with plus/web/ present using "cd web && npm run build:prod".`,
      );
    }
  }
}

console.log(
  `OK [check_web_prod_dist]: ${jsFiles.length} JS bundle(s) verified with Tempo Plus included` +
    (mainBundle ? ` — ${mainBundle}` : ` (${(totalBytes / 1024).toFixed(1)} KiB total)`),
);
