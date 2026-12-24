import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const STUDIO_ROOT = path.resolve(__dirname, "..");
export const REPO_ROOT = path.resolve(STUDIO_ROOT, "../..");
export const WEB_DIR = path.join(REPO_ROOT, "web");
export const WEB_DIST_DIR = path.join(WEB_DIR, "dist");
export const OUTFIT_FONT_PATH = path.join(WEB_DIR, "public", "fonts", "outfit-variable.woff2");
export const ANDROID_SHOWCASE_SCRIPT = path.join(REPO_ROOT, "scripts", "capture-showcase.sh");
export const ANDROID_COMPOSE_PREVIEW_DIR = path.join(REPO_ROOT, "app", "build", "compose-preview");
export const DEFAULT_OUTPUT_DIR = path.join(STUDIO_ROOT, "out");
