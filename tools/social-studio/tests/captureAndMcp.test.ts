import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateCaptionMarkdown } from "../src/caption";
import {
  buildDemoUrl,
  ingestAndroidPreviewSpecs,
  ingestAndroidShowcaseSpecs,
  routePathForWebView,
} from "../src/capture";
import { parseCliArgs } from "../src/cli";
import { loadManifestFile } from "../src/manifest";
import { handleJsonRpcMessage } from "../src/mcp";
import { STUDIO_ROOT } from "../src/paths";

describe("demo URL builder, Android ingestion, CLI, and MCP wrapper", () => {
  it("constructs Phase 1 web demo URLs across all supported views", () => {
    const defaults = {
      demoVariant: "university" as const,
      theme: "FOREST" as const,
      mode: "DARK" as const,
      blockStyle: "FILLED" as const,
      feel: "EXPRESSIVE" as const,
      fixedTime: "2026-10-14T10:25:00",
    };

    expect(routePathForWebView("now")).toBe("/");
    expect(routePathForWebView("timetable-day")).toBe("/timetable");
    expect(routePathForWebView("timetable-week")).toBe("/timetable");
    expect(routePathForWebView("meetups")).toBe("/meetups");
    expect(routePathForWebView("chat")).toBe("/meetups/showcase_studio_squad");
    expect(routePathForWebView("groups")).toBe("/friends");
    expect(routePathForWebView("compare")).toBe("/compare");

    const url = new URL(
      buildDemoUrl(
        "http://127.0.0.1:4173",
        {
          id: "chat-mobile",
          source: "web",
          view: "chat",
          viewport: "mobile",
          theme: "VIOLET",
          mode: "LIGHT",
          waitMs: 200,
        },
        defaults,
      ),
    );
    expect(url.pathname).toBe("/meetups/showcase_studio_squad");
    expect(url.searchParams.get("demo")).toBe("university");
    expect(url.searchParams.get("theme")).toBe("violet");
    expect(url.searchParams.get("mode")).toBe("light");
    expect(url.searchParams.get("style")).toBe("filled");
    expect(url.searchParams.get("feel")).toBe("expressive");
    expect(url.searchParams.get("fixedTime")).toBe("2026-10-14T10:25:00");
  });

  it("ingests Android Robolectric compose previews and showcase PNGs", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tempo-social-android-test-"));
    try {
      const previewSrc = path.join(tmp, "compose-preview");
      const showcaseSrc = path.join(tmp, "showcase");
      const outDir = path.join(tmp, "out");
      fs.mkdirSync(previewSrc, { recursive: true });
      fs.mkdirSync(showcaseSrc, { recursive: true });
      fs.writeFileSync(path.join(previewSrc, "friends_populated.png"), Buffer.from("fake-png"));
      fs.writeFileSync(path.join(showcaseSrc, "01-now.png"), Buffer.from("fake-now-png"));

      const previews = ingestAndroidPreviewSpecs(
        [{ id: "android-friends", source: "android-preview", previewFile: "friends_populated.png", previewDir: previewSrc }],
        outDir,
      );
      expect(previews.get("android-friends")?.filePath).toBe(path.join(outDir, "android-friends.png"));
      expect(fs.existsSync(path.join(outDir, "android-friends.png"))).toBe(true);

      const showcase = ingestAndroidShowcaseSpecs(
        [{ id: "android-now", source: "android-showcase", destination: "01-now", capturesDir: showcaseSrc, runScript: false }],
        {
          demoVariant: "university",
          theme: "FOREST",
          mode: "DARK",
          blockStyle: "FILLED",
          feel: "EXPRESSIVE",
          fixedTime: "2026-10-14T10:25:00",
        },
        outDir,
      );
      expect(showcase.get("android-now")?.filePath).toBe(path.join(outDir, "android-now.png"));
      expect(fs.existsSync(path.join(outDir, "android-now.png"))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("generates caption markdown and parses CLI flags", () => {
    const manifestPath = path.join(STUDIO_ROOT, "manifests", "release-0.8.2.yaml");
    const manifest = loadManifestFile(manifestPath);
    const md = generateCaptionMarkdown(manifest);

    expect(md).toContain("Tempo 0.8.2");
    expect(md).toContain("@axis.eco");
    expect(md).toContain("#TempoApp");

    const parsed = parseCliArgs([
      "render",
      manifestPath,
      "--out",
      "/tmp/out",
      "--audio",
      "/tmp/track.mp3",
      "--theme",
      "ocean",
      "--mode",
      "light",
      "--non-interactive",
    ]);
    expect(parsed.command).toBe("render");
    expect(parsed.audioPath).toBe("/tmp/track.mp3");
    expect(parsed.theme).toBe("OCEAN");
    expect(parsed.mode).toBe("LIGHT");
    expect(parsed.nonInteractive).toBe(true);
  });

  it("handles MCP JSON-RPC initialize, tools/list, list_themes, and validate_manifest", async () => {
    const initRes = await handleJsonRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(initRes?.result).toMatchObject({ serverInfo: { name: "tempo-social-studio" } });

    const listRes = await handleJsonRpcMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = (listRes?.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((t) => t.name)).toContain("render_campaign");
    expect(tools.map((t) => t.name)).toContain("validate_manifest");

    const themesRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_themes", arguments: { mode: "DARK" } },
    });
    const text = (themesRes?.result as { content: Array<{ text: string }> }).content[0].text;
    const themes = JSON.parse(text) as Array<{ preset: string }>;
    expect(themes).toHaveLength(6);

    const manifestPath = path.join(STUDIO_ROOT, "manifests", "release-0.8.2.yaml");
    const valRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "validate_manifest", arguments: { manifestPath } },
    });
    const valJson = JSON.parse(
      (valRes?.result as { content: Array<{ text: string }> }).content[0].text,
    ) as { valid: boolean; id: string };
    expect(valJson.valid).toBe(true);
    expect(valJson.id).toBe("release-0-8-2");
  });
});
