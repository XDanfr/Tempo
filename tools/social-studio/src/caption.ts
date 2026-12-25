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

export interface CaptionLintIssue {
  rule: "no-android-only" | "no-stale-fixture-name" | "no-hype-all-caps";
  match: string;
  message: string;
}

export interface CaptionLintResult {
  ok: boolean;
  issues: CaptionLintIssue[];
}

const ANDROID_ONLY_PATTERNS = [
  /\bandroid[\s-]+only\b/gi,
  /\bonly\s+(?:on|for)\s+android\b/gi,
  /\bexclusively\s+(?:on|for)\s+android\b/gi,
];

const STALE_FIXTURE_PATTERNS = [/\bMaya\b/g];

/**
 * Checks Instagram caption text against Tempo's cross-platform & fixture guardrails:
 * - Zero outdated "Android-only" phrasing
 * - Zero stale fixture names ("Maya" — canonical persona is Nadia Lin / @nadia)
 */
export function lintCaptionText(text: string): CaptionLintResult {
  const issues: CaptionLintIssue[] = [];

  for (const pattern of ANDROID_ONLY_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      issues.push({
        rule: "no-android-only",
        match: match[0],
        message: `Found outdated Android-only messaging ("${match[0]}"). Tempo supports Android, iOS, and PC via tempo.xdan.cc.`,
      });
    }
  }

  for (const pattern of STALE_FIXTURE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      issues.push({
        rule: "no-stale-fixture-name",
        match: match[0],
        message: `Found stale fixture name "${match[0]}". Use canonical Nadia Lin / @nadia university fixtures.`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
  };
}

export function writeCaptionDraft(manifest: CampaignManifest, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });
  const target = path.join(outputDir, "caption.md");
  const markdown = generateCaptionMarkdown(manifest);
  const lint = lintCaptionText(markdown);
  if (!lint.ok) {
    const summary = lint.issues.map((i) => `- [${i.rule}] ${i.message}`).join("\n");
    throw new Error(`Caption lint failed for manifest "${manifest.id}":\n${summary}`);
  }
  fs.writeFileSync(target, markdown, "utf-8");
  return target;
}
