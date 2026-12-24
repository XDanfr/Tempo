import fs from "node:fs";
import { OUTFIT_FONT_PATH } from "./paths";

export * from "./themeTokens";

let cachedFontDataUri: string | null = null;

/**
 * Reads the bundled Outfit variable font directly from web/public/fonts/outfit-variable.woff2
 * and encodes it as a data URI for deterministic Playwright & HTML rendering.
 */
export function loadOutfitFontDataUri(fontPath: string = OUTFIT_FONT_PATH): string {
  if (fontPath === OUTFIT_FONT_PATH && cachedFontDataUri) {
    return cachedFontDataUri;
  }
  const buf = fs.readFileSync(fontPath);
  const uri = `data:font/woff2;base64,${buf.toString("base64")}`;
  if (fontPath === OUTFIT_FONT_PATH) {
    cachedFontDataUri = uri;
  }
  return uri;
}
