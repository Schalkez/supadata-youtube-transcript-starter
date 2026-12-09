# Supadata YouTube Transcript Starter

A minimal, production-ready TypeScript starter template for extracting video metadata, timestamped transcripts, and `.srt` subtitles from YouTube (and TikTok, Instagram, X/Twitter) using the official [`@supadata/js`](https://www.npmjs.com/package/@supadata/js) SDK.

Built with strict TypeScript, zero hardcoded secrets, automatic async job polling (`jobId` -> `getJobStatus`), and clean SRT subtitle export.

> Powered by [Supadata](https://supadata.ai/r/P163KRWS) · [Read the full TypeScript + Cloudflare Workers Tutorial](https://schalkez.github.io/supadata-youtube-transcript-starter/)
>
> [![Powered by Supadata](https://supadata.ai/badge/powered-by-supadata-light-small.svg)](https://supadata.ai/r/P163KRWS)

## Features

- **Official `@supadata/js` SDK**: Typed wrapper around `supadata.transcript()`, `supadata.transcript.getJobStatus()`, and `supadata.metadata()`.
- **Sync + Async Job Handling**: Automatically handles immediate transcript responses and polls `jobId` for longer videos.
- **SRT Subtitle Formatter**: Converts Supadata millisecond `TranscriptChunk[]` (`offset`, `duration`) into valid `.srt` files.
- **CLI + Library**: Import the typed helpers in your Node/TypeScript app or run from the command line.
- **Tested**: Includes unit tests using Node's built-in `node:test` runner.

## Quick Start

1. **Install dependencies**

```bash
npm install
```

2. **Configure your API key**

Get a free API key from [Supadata](https://supadata.ai/r/P163KRWS) and set it in `.env` (loaded automatically by the CLI) or export it in your shell:

```bash
cp .env.example .env
# Then replace your_supadata_api_key_here inside .env
# (or run: export SUPADATA_API_KEY="your_supadata_api_key_here")
```

3. **Run the CLI**

```bash
npm run start -- "https://www.youtube.com/watch?v=dQw4w9WgXcQ" --lang=en --mode=auto --format=srt
```

Output formats:
- `--format=srt` (default): Prints SubRip (`.srt`) cues to stdout and metadata to stderr.
- `--format=json`: Prints `{ metadata, transcript, srt }` JSON.
- `--format=text`: Requests plain text (`text: true`) and prints the full transcript.

Modes:
- `--mode=native`: Only fetch existing captions/transcripts (fastest & lowest cost).
- `--mode=auto` (default): Fetch existing captions or fall back to AI transcription when unavailable.
- `--mode=generate`: Always generate an AI transcript.

## Programmatic Usage

```ts
import {
  createSupadataClient,
  fetchVideoPackage,
} from "supadata-youtube-transcript-starter";

const supadata = createSupadataClient(process.env.SUPADATA_API_KEY);

const pkg = await fetchVideoPackage(supadata, {
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  lang: "ja",
  mode: "auto",
});

console.log(pkg.metadata.title);
console.log(pkg.srt);
```

## Scripts

```bash
npm run typecheck   # Strict TypeScript check
npm run build       # Compile src/ and test/ to dist/
npm test            # Build and run unit tests
npm run check       # Typecheck + build + unit tests
```

## License

MIT
