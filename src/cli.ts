#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SupadataError } from "@supadata/js";
import {
  createSupadataClient,
  fetchTranscriptWithPolling,
  fetchVideoPackage,
  type TranscriptMode,
} from "./index.js";

const USAGE =
  "Usage: supadata-transcript <video-url> [--lang=en] [--mode=native|auto|generate] [--format=srt|json|text] [--help]";

export function loadDotEnv(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): void {
  const envPath = resolve(cwd, ".env");
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).replace(/^export\s+/, "").trim();
    if (!key || env[key] !== undefined) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
}

export function parseCliArgs(argv: readonly string[]): {
  help: boolean;
  url: string;
  lang: string | undefined;
  mode: TranscriptMode;
  format: "srt" | "json" | "text";
} {
  const args = argv.slice(2);
  let help = false;
  let url = "";
  let lang: string | undefined;
  let mode: TranscriptMode = "auto";
  let format: "srt" | "json" | "text" = "srt";

  for (const arg of args) {
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--lang=")) {
      const val = arg.slice("--lang=".length).trim();
      if (!val) throw new Error("--lang cannot be empty.");
      lang = val;
    } else if (arg.startsWith("--mode=")) {
      const val = arg.slice("--mode=".length).trim();
      if (val === "native" || val === "auto" || val === "generate") {
        mode = val;
      } else {
        throw new Error(`Invalid --mode "${val}". Expected native, auto, or generate.`);
      }
    } else if (arg.startsWith("--format=")) {
      const val = arg.slice("--format=".length).trim();
      if (val === "srt" || val === "json" || val === "text") {
        format = val;
      } else {
        throw new Error(`Invalid --format "${val}". Expected srt, json, or text.`);
      }
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!url) {
      url = arg.trim();
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  return { help, url, lang, mode, format };
}

export async function runCli(argv: readonly string[] = process.argv): Promise<void> {
  loadDotEnv();
  const { help, url, lang, mode, format } = parseCliArgs(argv);
  if (help) {
    console.log(USAGE);
    return;
  }
  if (!url) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const client = createSupadataClient();

  if (format === "text") {
    const transcript = await fetchTranscriptWithPolling(client, { url, lang, mode, text: true });
    if (typeof transcript.content === "string") {
      console.log(transcript.content);
    } else if (Array.isArray(transcript.content)) {
      console.log(transcript.content.map((c) => c.text.trim()).filter(Boolean).join(" "));
    } else {
      console.log(JSON.stringify(transcript, null, 2));
    }
    return;
  }

  const pkg = await fetchVideoPackage(client, { url, lang, mode });
  if (format === "json") {
    console.log(JSON.stringify(pkg, null, 2));
    return;
  }

  const author = pkg.metadata.author?.displayName || pkg.metadata.author?.username || "(unknown)";
  const available = (pkg.transcript.availableLangs ?? []).join(", ");
  console.error(`Title: ${pkg.metadata.title ?? "(untitled)"}`);
  console.error(`Author: ${author}`);
  console.error(`Language: ${pkg.transcript.lang} (available: ${available})`);
  console.log(pkg.srt);
}

const isEntrypoint =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  runCli().catch((err) => {
    if (err instanceof SupadataError) {
      console.error(`SupadataError [${err.error}]: ${err.message} (${err.details})`);
    } else {
      console.error(err instanceof Error ? err.message : String(err));
    }
    process.exitCode = 1;
  });
}
