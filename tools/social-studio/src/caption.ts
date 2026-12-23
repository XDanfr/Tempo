import fs from "node:fs";
import path from "node:path";
import type { CampaignManifest } from "./manifest";

export function generateCaptionMarkdown(manifest: CampaignManifest): string {
  const cap = manifest.caption;
  const title = cap?.headline ?? manifest.title;
  const summary = cap?.summary ?? `Introducing ${manifest.title}.`;
  const highlights = cap?.highlights ?? [];
  const cta = cap?.cta ?? "Try Tempo on Android or open Tempo Web in any browser.";
  const hashtags = (cap?.hashtags ?? ["#TempoApp", "#MaterialYou", "#Productivity"]).map((tag) =>
    tag.startsWith("#") ? tag : `#${tag}`,
  );

  const lines: string[] = [
    `# Instagram Caption Draft — ${manifest.title}`,
    "",
    `- **Account:** ${manifest.brandHandle}`,
    `- **Theme:** ${manifest.theme} (${manifest.mode}, ${manifest.feel})`,
    ...(manifest.version ? [`- **Version:** ${manifest.version}`] : []),
    "",
    "---",
    "",
    title,
    "",
    summary,
  ];

  if (highlights.length > 0) {
    lines.push("");
    for (const item of highlights) {
      lines.push(`• ${item}`);
    }
  }

  lines.push("", cta, "", hashtags.join(" "), "");
  return lines.join("\n");
}

export function writeCaptionDraft(manifest: CampaignManifest, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });
  const target = path.join(outputDir, "caption.md");
  fs.writeFileSync(target, generateCaptionMarkdown(manifest), "utf-8");
  return target;
}
