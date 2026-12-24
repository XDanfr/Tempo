import readline from "node:readline";
import { z } from "zod";
import { captureManifestAssets } from "./capture";
import { loadManifestFile, ThemeModeSchema, ThemePresetSchema } from "./manifest";
import { renderCampaign } from "./pipeline";
import { resolveStudioTheme, TEMPO_PRESETS } from "./theme";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const MCP_TOOLS = [
  {
    name: "list_themes",
    description: "List all 6 Tempo color presets (FOREST, OCEAN, AMBER, RED, VIOLET, ROSE) with dark and light hex tokens.",
    inputSchema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["DARK", "LIGHT"], default: "DARK" },
      },
    },
  },
  {
    name: "validate_manifest",
    description: "Validate a JSON or YAML Tempo Instagram campaign manifest against the strict schema.",
    inputSchema: {
      type: "object",
      required: ["manifestPath"],
      properties: {
        manifestPath: { type: "string", description: "Path to a JSON or YAML campaign manifest." },
      },
    },
  },
  {
    name: "capture_views",
    description: "Capture Tempo Web demo-mode and/or Android showcase screenshots defined in a campaign manifest.",
    inputSchema: {
      type: "object",
      required: ["manifestPath", "outputDir"],
      properties: {
        manifestPath: { type: "string" },
        outputDir: { type: "string" },
      },
    },
  },
  {
    name: "render_campaign",
    description: "Render 4:5 (1080x1350) PNG slides, a 9:16 (1080x1920) Remotion Reel MP4, and a caption draft from a manifest.",
    inputSchema: {
      type: "object",
      required: ["manifestPath"],
      properties: {
        manifestPath: { type: "string" },
        outputDir: { type: "string" },
        audioPath: { type: "string" },
        theme: { type: "string", enum: [...TEMPO_PRESETS] },
        mode: { type: "string", enum: ["DARK", "LIGHT"] },
        skipCarousel: { type: "boolean" },
        skipReel: { type: "boolean" },
      },
    },
  },
];

export async function handleMcpToolCall(
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  try {
    switch (name) {
      case "list_themes": {
        const mode = ThemeModeSchema.default("DARK").parse(args.mode);
        const themes = TEMPO_PRESETS.map((preset) => {
          const resolved = resolveStudioTheme(preset, mode, "EXPRESSIVE");
          return {
            preset,
            mode,
            primary: resolved.roles.primary,
            background: resolved.roles.background,
            surfaceContainerHigh: resolved.roles.surfaceContainerHigh,
            tertiary: resolved.roles.tertiary,
          };
        });
        return { content: [{ type: "text", text: JSON.stringify(themes, null, 2) }] };
      }

      case "validate_manifest": {
        const { manifestPath } = z.object({ manifestPath: z.string().min(1) }).parse(args);
        const manifest = loadManifestFile(manifestPath);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  valid: true,
                  id: manifest.id,
                  title: manifest.title,
                  theme: manifest.theme,
                  mode: manifest.mode,
                  captures: manifest.captures.length,
                  carouselSlides: manifest.carousel?.slides.length ?? 0,
                  reelScenes: manifest.reel?.scenes.length ?? 0,
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      case "capture_views": {
        const parsed = z
          .object({ manifestPath: z.string().min(1), outputDir: z.string().min(1) })
          .parse(args);
        const manifest = loadManifestFile(parsed.manifestPath);
        const captured = await captureManifestAssets(manifest, parsed.outputDir);
        return {
          content: [{ type: "text", text: JSON.stringify(Array.from(captured.values()), null, 2) }],
        };
      }

      case "render_campaign": {
        const parsed = z
          .object({
            manifestPath: z.string().min(1),
            outputDir: z.string().optional(),
            audioPath: z.string().optional(),
            theme: ThemePresetSchema.optional(),
            mode: ThemeModeSchema.optional(),
            skipCarousel: z.boolean().optional(),
            skipReel: z.boolean().optional(),
          })
          .parse(args);
        const result = await renderCampaign(parsed.manifestPath, {
          outputDir: parsed.outputDir,
          audioPath: parsed.audioPath,
          themeOverride: parsed.theme,
          modeOverride: parsed.mode,
          skipCarousel: parsed.skipCarousel,
          skipReel: parsed.skipReel,
        });
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      }

      default:
        return {
          isError: true,
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
        };
    }
  } catch (err) {
    return {
      isError: true,
      content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
    };
  }
}

export async function handleJsonRpcMessage(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  if (req.id === undefined) {
    return null;
  }

  switch (req.method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "tempo-social-studio", version: "0.1.0" },
        },
      };

    case "tools/list":
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: { tools: MCP_TOOLS },
      };

    case "tools/call": {
      const toolName = typeof req.params?.name === "string" ? req.params.name : "";
      const toolArgs =
        req.params?.arguments && typeof req.params.arguments === "object"
          ? (req.params.arguments as Record<string, unknown>)
          : {};
      const res = await handleMcpToolCall(toolName, toolArgs);
      return { jsonrpc: "2.0", id: req.id, result: res };
    }

    default:
      return {
        jsonrpc: "2.0",
        id: req.id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      };
  }
}

/**
 * Starts a newline-delimited JSON-RPC 2.0 MCP server over stdin/stdout.
 */
export function startMcpStdioServer(): void {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const res = await handleJsonRpcMessage(req);
      if (res) {
        process.stdout.write(`${JSON.stringify(res)}\n`);
      }
    } catch (err) {
      const errorRes: JsonRpcResponse = {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: err instanceof Error ? err.message : "Parse error" },
      };
      process.stdout.write(`${JSON.stringify(errorRes)}\n`);
    }
  });
}
