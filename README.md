# Triolingo

![The partner's voice orb](docs/images/partner.webp)

Triolingo is a voice tutor for speaking practice that runs on your Mac. You talk out loud with a
partner in English, Spanish, French, German, Italian or Dutch, then get feedback on what you
actually said. Stats tracks your progress, and for English there's a pronunciation check that runs
on the device.

GPT-6.2 Astra (OpenAI) plays the partner and writes the feedback, and Deepgram handles the speech.
Claude (Anthropic) can do both instead. Everything else runs locally. There are no accounts.

## Quick start

It needs macOS, Bun 1.4, Google Chrome, a Deepgram API key and a key for at least one model:
OpenAI for GPT-6.2 Astra or Anthropic for Claude.

```sh
bun install
cp .env.example .env   # fill in DEEPGRAM_API_KEY and OPENAI_API_KEY or ANTHROPIC_API_KEY
bun start
```

`bun start` builds the web app and serves it at http://localhost:8787. Open it in Chrome and press
Start practice. Wear headphones if you can, or the partner may hear itself and stop mid-sentence.
On its first start the server also downloads the 632 MB pronunciation model in the background (see
[Pronunciation check](#pronunciation-check)).

Stick to `localhost` rather than the `127.0.0.1` in the server log. Chrome keeps the microphone
permission and the installed app separately for each. Your data goes to
`~/Library/Application Support/Triolingo` unless `TRIOLINGO_DATA_DIR` in `.env` points to another
absolute path.

## Features

- Quick setup on Home sets the language and a topic or a situation to act out, like a job interview.
- You pick the partner's model, name, voice, speed, personality and patience.
- Gentle corrections. The partner says your idea back the right way in its reply instead of
  stopping you.
- It remembers what you told it and steers the talk toward one or two of your earlier mistake
  patterns.
- Hold Space to think, or talk over the partner to stop it. Subtitles and a timer run alongside.
- A report after each conversation, with your mistakes played back in your own voice and more
  natural ways to say a few sentences. Your numbers sit next to your average for the 14 days before.
- Stats per language: a progress chart, mistake patterns from new to mastered, a practice calendar
  and the conversation history.
- Keyboard and screen-reader support and a reduce motion switch. Chrome can install it as an app,
  and one button deletes all practice data.

| Home                           | Report                                      | Stats                            |
| ------------------------------ | ------------------------------------------- | -------------------------------- |
| ![Home](docs/images/home.webp) | ![Feedback report](docs/images/report.webp) | ![Stats](docs/images/stats.webp) |

## Models

Settings lists the models smartest first: Gemini 4 Carbon, which is coming soon, GPT-6.2 Astra, the
default, and Claude Sonnet 5.5. The model you pick talks with you and then writes the feedback.
With Claude, Sonnet 5.5 talks and Opus 5.5 writes the feedback. GPT-6.2 Astra needs `OPENAI_API_KEY`
in `.env`, and Claude needs `ANTHROPIC_API_KEY`.

A model without its key shows as temporarily unavailable, so to take one away on this computer,
leave its key out. If it's the one you picked, GPT-6.2 Astra takes its place, or the smartest model
left if GPT-6.2 Astra is unavailable too, and your pick comes back with the key. A conversation
keeps its model to the end, and the same model writes its feedback unless it's gone by then.

## Pronunciation check

The check runs in Chrome and needs WebGPU with the `shader-f16` feature. It's on by default: "Check
my pronunciation" in Settings, under Feedback. Its phoneme model is a one-time 632 MB download into
the data folder, and the server fetches it in the background, at startup while the check is on and
as soon as you turn the check on. Settings and the report show the progress, and a check that waits
for the model runs once it's in. If the download fails, press Try again there or download the model
from the terminal:

```sh
bun run setup:model
```

After each English conversation, the report lists the sounds that came out differently, with your
audio, and Stats tracks them.

[ADR-0002](docs/adr/0002-phoneme-model-on-webgpu.md) explains why the model runs on WebGPU. The
thresholds and the American variants the check accepts are in
[ADR-0003](docs/adr/0003-pronunciation-thresholds-from-synthetic-speech.md) and
[ADR-0004](docs/adr/0004-accept-american-variants.md).

## Start at login (optional)

A launch agent can start the server at login and keep it running:

```sh
bun run launch-agent:install
bun run launch-agent:uninstall
```

- If the repo is in Documents, Desktop, Downloads or iCloud Drive, macOS asks whether bun may access
  that folder. Allow it, or the agent can't read the code and keeps restarting. The log is in
  `~/Library/Logs/Triolingo/server.log`.
- It serves the web app as built at install time and reads `.env` only at startup. Install again
  after you pull or edit `.env`.
- With the agent on port 8787, `bun start` fails and the dev proxy ends up at the installed server.
  Uninstall it before working on the code or moving the repo.

## Development

`bun run dev` starts the server on 8787 and Vite on http://localhost:5173, which proxies `/api` and
the WebSockets to it. For another Vite port, set `TRIOLINGO_WEB_PORT` in the root `.env`. The
server's Host and Origin check reads it too.

`bun run check` runs the typecheck, oxlint, the oxfmt check, `bun test` and Vitest for the web app,
and `bun run e2e` runs Playwright in Chrome with two projects. "mocked" serves a production build
on port 4173 and mocks the API and the Deepgram sockets in the page. "full stack" runs
`apps/server/test-server.ts` on port 4174, the real server with a temporary data folder and
stand-ins for the paid services, and follows one conversation through to the report and Stats.

## How it works

The live conversation runs in the browser. An audio worklet streams the microphone to Deepgram
Flux, which transcribes it and decides when your turn ends. The browser talks to Deepgram through a
WebSocket relay on the local server that keeps the API key out of the page
([ADR-0001](docs/adr/0001-deepgram-through-a-local-relay.md)). An XState machine then asks the
server for a reply from the partner model: Claude Sonnet 5.5 through the Anthropic SDK or GPT-6.2
Astra through the OpenAI Chat Completions API. Each sentence goes to Aura-2 as soon as it has
streamed in, and the partner starts speaking before the rest of the reply arrives.

When the conversation ends, the browser uploads the recording and the server queues an analysis job
in SQLite, where it survives a restart. Deepgram nova-3 transcribes the recording again with word
timings. Then the conversation's model writes the feedback as structured output against the shared
Zod schema. For Claude that's Opus 5.5 rather than Sonnet. The same job computes the fluency
numbers and updates your mistake patterns and the partner's memory. For English, a browser worker
then runs the phoneme model on WebGPU ([ADR-0002](docs/adr/0002-phoneme-model-on-webgpu.md)).

## Limitations

- The partner answers about 3.4 s after you stop talking (median of three test conversations,
  through a VPN). About half of that is Flux deciding your turn is over. GPT-6.2 Astra is slower to
  start a reply: its first words take a median of 2.0 s (three test replies).
- Chrome only. The server doesn't answer range requests, and Safari needs them to play the mistake
  clips.
- The feedback only sees what speech recognition heard. Recognition sometimes fixes a mistake
  ("I eated" came back as "I ate") or mishears correct speech.
- The pronunciation thresholds were calibrated on synthetic American speech and haven't been checked
  on real learners. Expected sounds follow espeak-ng's US English, so another native accent can show
  up as a mistake.

## License

Not chosen yet. It has to be GPL-compatible because the pronunciation check uses espeak-ng
(GPL-3.0).
