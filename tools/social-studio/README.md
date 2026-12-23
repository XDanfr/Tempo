# Tempo Social Studio (`tools/social-studio`)

Repeatable, isolated Instagram asset pipeline for Tempo:
- **4:5 (`1080x1350`)** single posts and multi-slide carousels (PNG, enforced safe text margins).
- **9:16 (`1080x1920`)** beat-paced Reels rendered with **Remotion** (H.264 MP4, Material 3 Expressive spring motion, Outfit variable typography, configurable BPM beat-grid).
- **Design Token Parity**: Imports `presetColorScheme`, `SUBJECT_COLOURS`, and Material 3 Expressive shape tokens directly from `web/src/design/theme.ts`, and loads Outfit from `web/public/fonts/outfit-variable.woff2`.
- **Phase 1 Demo Mode Captures**: Drives Tempo Web's URL-driven demo mode (`?demo=university|work&theme=...&mode=...&style=...&feel=...&fixedTime=...`) across mobile (`390x844`) and desktop (`1280x800`) viewports, plus optional Android QA showcase (`scripts/capture-showcase.sh`) and Robolectric Compose preview (`app/build/compose-preview/`) ingestion.
- **No auto-publishing**: Generates ready-to-post media packs and `caption.md` drafts locally or as GitHub Actions artifacts without Instagram API credentials.

## Quick Start

1. Build Tempo Web once:
   ```bash
   cd web && npm ci && npm run build
   ```
2. Install Social Studio dependencies:
   ```bash
   cd tools/social-studio && npm install
   ```
3. Render the sample 0.8.2 release pack:
   ```bash
   npm run render -- manifests/release-0.8.2.yaml
   ```

In an interactive terminal, the CLI asks whether you want to include a background music/audio track (defaulting to a silent beat-paced Reel if declined). You can also pass `--audio path/to/track.mp3` or `--non-interactive` (automatic in CI/headless shells).

## CLI Commands

- `npm run validate -- manifests/release-0.8.2.yaml` — Validate a JSON or YAML manifest.
- `npm run capture -- manifests/release-0.8.2.yaml -o out/captures` — Capture screenshots only.
- `npm run render -- manifests/release-0.8.2.yaml [--audio track.mp3] [--theme OCEAN] [--mode LIGHT] [--skip-reel] [--skip-carousel] [--non-interactive]`
- `npm run mcp` — Start the stdio JSON-RPC 2.0 MCP server (`list_themes`, `validate_manifest`, `capture_views`, `render_campaign`).

## Testing

```bash
npm run typecheck
npm test
```
