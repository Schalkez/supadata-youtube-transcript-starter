import {
  type JobResult,
  type Metadata,
  Supadata,
  SupadataError,
  type Transcript,
  type TranscriptChunk,
  type TranscriptOrJobId,
} from "@supadata/js";

export type TranscriptMode = "native" | "auto" | "generate";

export interface FetchTranscriptOptions {
  url: string;
  lang?: string;
  mode?: TranscriptMode;
  text?: boolean;
  pollIntervalMs?: number;
  maxPollAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface SupadataTranscriptClient {
  transcript: ((params: {
    url: string;
    lang?: string;
    text?: boolean;
    mode?: TranscriptMode;
  }) => Promise<TranscriptOrJobId>) & {
    getJobStatus: (jobId: string) => Promise<JobResult<Transcript>>;
  };
  metadata: (params: { url: string }) => Promise<Metadata>;
}

export interface VideoTranscriptPackage {
  metadata: Metadata;
  transcript: Transcript;
  srt: string;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function createSupadataClient(apiKey = process.env.SUPADATA_API_KEY): Supadata {
  const key = apiKey?.trim();
  if (!key) {
    throw new Error(
      "Missing SUPADATA_API_KEY. Copy .env.example to .env or export SUPADATA_API_KEY in your shell.",
    );
  }
  return new Supadata({ apiKey: key });
}

export function formatSrtTimestamp(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;
  const hours = Math.floor(safeMs / 3_600_000);
  const minutes = Math.floor((safeMs % 3_600_000) / 60_000);
  const seconds = Math.floor((safeMs % 60_000) / 1000);
  const millis = safeMs % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}

export function formatTranscriptAsSrt(chunks: readonly TranscriptChunk[]): string {
  const lines: string[] = [];
  let cueIndex = 1;
  for (const chunk of chunks) {
    const text = chunk.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const startMs = Number.isFinite(chunk.offset) ? Math.max(0, Math.round(chunk.offset)) : 0;
    const durMs =
      Number.isFinite(chunk.duration) && chunk.duration > 0 ? Math.round(chunk.duration) : 2500;
    const endMs = startMs + durMs;
    lines.push(`${cueIndex}\n${formatSrtTimestamp(startMs)} --> ${formatSrtTimestamp(endMs)}\n${text}`);
    cueIndex += 1;
  }
  return lines.join("\n\n");
}

function normalizeVideoUrl(rawUrl: string): string {
  const url = rawUrl.trim();
  if (!url) {
    throw new Error("A non-empty video URL is required.");
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid video URL: ${url}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Video URL must use http:// or https://.");
  }
  return url;
}

export async function fetchTranscriptWithPolling(
  client: Pick<SupadataTranscriptClient, "transcript">,
  options: FetchTranscriptOptions,
): Promise<Transcript> {
  const url = normalizeVideoUrl(options.url);

  const pollIntervalMs = options.pollIntervalMs ?? 1500;
  if (!Number.isFinite(pollIntervalMs) || pollIntervalMs < 0) {
    throw new Error("pollIntervalMs must be a finite number >= 0.");
  }
  const maxPollAttempts = options.maxPollAttempts ?? 20;
  if (!Number.isInteger(maxPollAttempts) || maxPollAttempts < 1) {
    throw new Error("maxPollAttempts must be an integer >= 1.");
  }
  const sleep = options.sleep ?? defaultSleep;

  const initial = await client.transcript({
    url,
    lang: options.lang,
    mode: options.mode ?? "auto",
    text: options.text ?? false,
  });

  if (!("jobId" in initial)) {
    return initial;
  }

  for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
    await sleep(pollIntervalMs);
    const job = await client.transcript.getJobStatus(initial.jobId);
    if (job.status === "completed") {
      if (!job.result) {
        throw new Error(`Supadata transcript job ${initial.jobId} completed without a result`);
      }
      return job.result;
    }
    if (job.status === "failed") {
      throw new SupadataError({
        error: job.error?.error ?? "internal-error",
        message: job.error?.message ?? "Supadata transcript job failed",
        details: job.error?.details ?? "",
        documentationUrl: job.error?.documentationUrl,
      });
    }
  }

  throw new Error(`Supadata transcript job ${initial.jobId} timed out after ${maxPollAttempts} polls`);
}

export async function fetchVideoPackage(
  client: SupadataTranscriptClient,
  options: Omit<FetchTranscriptOptions, "text">,
): Promise<VideoTranscriptPackage> {
  const url = normalizeVideoUrl(options.url);
  const [metadata, transcript] = await Promise.all([
    client.metadata({ url }),
    fetchTranscriptWithPolling(client, { ...options, url, text: false }),
  ]);

  const srt = Array.isArray(transcript.content) ? formatTranscriptAsSrt(transcript.content) : "";
  return { metadata, transcript, srt };
}
