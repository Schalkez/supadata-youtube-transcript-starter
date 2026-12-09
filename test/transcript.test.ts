import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SupadataError, type Transcript } from "@supadata/js";
import {
  createSupadataClient,
  fetchTranscriptWithPolling,
  fetchVideoPackage,
  formatSrtTimestamp,
  formatTranscriptAsSrt,
} from "../src/index.js";

describe("supadata-youtube-transcript-starter", () => {
  it("throws a clear error when SUPADATA_API_KEY is missing", () => {
    assert.throws(() => createSupadataClient(""), /Missing SUPADATA_API_KEY/);
  });

  it("formats millisecond timestamps and SRT cues cleanly", () => {
    assert.equal(formatSrtTimestamp(-50), "00:00:00,000");
    assert.equal(formatSrtTimestamp(3_661_045), "01:01:01,045");

    const srt = formatTranscriptAsSrt([
      { text: "  Hello   world ", offset: 1200, duration: 2400, lang: "en" },
      { text: "   ", offset: 4000, duration: 1000, lang: "en" },
      { text: "Second line", offset: 5000, duration: 0, lang: "en" },
    ]);

    assert.equal(
      srt,
      [
        "1\n00:00:01,200 --> 00:00:03,600\nHello world",
        "2\n00:00:05,000 --> 00:00:07,500\nSecond line",
      ].join("\n\n"),
    );
  });

  it("returns synchronous Transcript immediately without polling", async () => {
    const sample: Transcript = {
      lang: "ja",
      availableLangs: ["ja", "en"],
      content: [{ text: "こんにちは", offset: 0, duration: 1500, lang: "ja" }],
    };

    const transcriptFn = Object.assign(async () => sample, {
      getJobStatus: async () => {
        throw new Error("Should not poll for sync transcript");
      },
    });

    const result = await fetchTranscriptWithPolling(
      { transcript: transcriptFn },
      { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", lang: "ja" },
    );

    assert.equal(result.lang, "ja");
    assert.equal(Array.isArray(result.content), true);
  });

  it("polls async jobId until completed", async () => {
    let polls = 0;
    const sample: Transcript = {
      lang: "en",
      availableLangs: ["en"],
      content: [{ text: "Done", offset: 500, duration: 1000, lang: "en" }],
    };

    const transcriptFn = Object.assign(async () => ({ jobId: "job_123" }), {
      getJobStatus: async (jobId: string) => {
        assert.equal(jobId, "job_123");
        polls += 1;
        if (polls < 2) {
          return { status: "active" as const, result: null };
        }
        return { status: "completed" as const, result: sample };
      },
    });

    const result = await fetchTranscriptWithPolling(
      { transcript: transcriptFn },
      {
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        pollIntervalMs: 1,
        maxPollAttempts: 5,
        sleep: async () => {},
      },
    );

    assert.equal(polls, 2);
    assert.deepEqual(result, sample);
  });

  it("propagates SupadataError when async transcript job fails", async () => {
    const transcriptFn = Object.assign(async () => ({ jobId: "job_fail" }), {
      getJobStatus: async () => ({
        status: "failed" as const,
        error: {
          error: "transcript-unavailable" as const,
          message: "No transcript available",
          details: "Captions disabled",
        },
      }),
    });

    await assert.rejects(
      () =>
        fetchTranscriptWithPolling(
          { transcript: transcriptFn },
          {
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            pollIntervalMs: 1,
            sleep: async () => {},
          },
        ),
      (err: unknown) => err instanceof SupadataError && err.error === "transcript-unavailable",
    );
  });

  it("throws timeout error when polling exceeds maxPollAttempts", async () => {
    const transcriptFn = Object.assign(async () => ({ jobId: "job_slow" }), {
      getJobStatus: async () => ({ status: "queued" as const, result: null }),
    });

    await assert.rejects(
      () =>
        fetchTranscriptWithPolling(
          { transcript: transcriptFn },
          {
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            pollIntervalMs: 1,
            maxPollAttempts: 2,
            sleep: async () => {},
          },
        ),
      /timed out after 2 polls/,
    );
  });

  it("builds a complete VideoTranscriptPackage with metadata and SRT", async () => {
    const pkg = await fetchVideoPackage(
      {
        metadata: async () => ({
          platform: "youtube",
          type: "video",
          id: "dQw4w9WgXcQ",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          title: "Sample Japanese Lesson",
          description: null,
          author: {
            username: "washicho",
            displayName: "Washicho",
            avatarUrl: "",
            verified: false,
          },
          stats: { views: 100, likes: 10, comments: 1, shares: 0 },
          media: {
            type: "video",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            duration: 60,
            width: 1280,
            height: 720,
            thumbnailUrl: "",
          },
          tags: ["japanese"],
          createdAt: "2026-01-01T00:00:00Z",
          additionalData: {},
        }),
        transcript: Object.assign(
          async () => ({
            lang: "ja",
            availableLangs: ["ja"],
            content: [{ text: "おはようございます", offset: 1000, duration: 2000, lang: "ja" }],
          }),
          {
            getJobStatus: async () => {
              throw new Error("Unexpected poll");
            },
          },
        ),
      },
      { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", lang: "ja" },
    );

    assert.equal(pkg.metadata.title, "Sample Japanese Lesson");
    assert.equal(pkg.srt, "1\n00:00:01,000 --> 00:00:03,000\nおはようございます");
  });
});
