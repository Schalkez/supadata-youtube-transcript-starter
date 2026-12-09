#!/usr/bin/env node
import { SupadataError } from "@supadata/js";
import {
  createSupadataClient,
  fetchTranscriptWithPolling,
  fetchVideoPackage,
  type TranscriptMode,
} from "./index.js";

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  let url = "";
  let lang: string | undefined;
  let mode: TranscriptMode = "auto";
  let format: "srt" | "json" | "text" = "srt";

  for (const arg of args) {
    if (arg.startsWith("--lang=")) lang = arg.slice("--lang=".length).trim() || undefined;
    else if (arg.startsWith("--mode=")) {
      const val = arg.slice("--mode=".length).trim();
      if (val === "native" || val === "auto" || val === "generate") mode = val;
    } else if (arg.startsWith("--format=")) {
      const val = arg.slice("--format=".length).trim();
      if (val === "srt" || val === "json" || val === "text") format = val;
    } else if (!arg.startsWith("--") && !url) {
      url = arg.trim();
    }
  }

  return { url, lang, mode, format };
}

async function main() {
  const { url, lang, mode, format } = parseArgs(process.argv);
  if (!url) {
    console.error(
      "Usage: supadata-transcript <video-url> [--lang=en] [--mode=native|auto|generate] [--format=srt|json|text]",
    );
    process.exitCode = 1;
    return;
  }

  const client = createSupadataClient();

  if (format === "text") {
    const transcript = await fetchTranscriptWithPolling(client, { url, lang, mode, text: true });
    console.log(typeof transcript.content === "string" ? transcript.content : JSON.stringify(transcript, null, 2));
    return;
  }

  const pkg = await fetchVideoPackage(client, { url, lang, mode });
  if (format === "json") {
    console.log(JSON.stringify(pkg, null, 2));
    return;
  }

  console.error(`Title: ${pkg.metadata.title ?? "(untitled)"}`);
  console.error(`Author: ${pkg.metadata.author.displayName}`);
  console.error(`Language: ${pkg.transcript.lang} (available: ${pkg.transcript.availableLangs.join(", ")})`);
  console.log(pkg.srt);
}

main().catch((err) => {
  if (err instanceof SupadataError) {
    console.error(`SupadataError [${err.error}]: ${err.message} (${err.details})`);
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exitCode = 1;
});
