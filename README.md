# triolingo

![The partner: a soft blue blob with a smiling face that breathes and blinks](docs/images/partner.webp)

Practise speaking a language out loud with a friendly partner, then see how it went.

triolingo is a voice tutor for speaking practice that runs on your own Mac. You talk out loud with
an animated partner in English, Spanish, French, German, Italian or Dutch. Afterwards you get
feedback on what you actually said: what went well, your mistakes with your own voice to play back,
more natural ways to say things, and how your numbers compare with the last 14 days. For English it
can also check your pronunciation, right on your computer. Stats follows your progress over time.

The partner and the feedback run on Claude (Anthropic), the speech on Deepgram. The rest is local:
a Bun + Hono server on 127.0.0.1 with SQLite, a React web app, Zod contracts shared by both, and a
pronunciation package in plain TypeScript. It's a portfolio MVP for one person on one machine, with
no accounts. The [quick start](#quick-start) gets it running.

| Home                                                                                           | A conversation                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Home: the partner above "Ready when you are" and a round Start button](docs/images/home.png) | ![A conversation: the partner is speaking, 9:59 is left under the End button, and the subtitles show what you said and the partner's reply](docs/images/conversation.png) |

## Quick start

You need:

- macOS (the default data folder and the optional launch agent are macOS-specific)
- Bun 1.4: `brew install oven-sh/bun/bun`
- Google Chrome
- an Anthropic API key and a Deepgram API key

In the repo folder:

```sh
bun install
cp .env.example .env
```

Fill in `ANTHROPIC_API_KEY` and `DEEPGRAM_API_KEY` in `.env`, then start it:

```sh
bun start
```

This builds the web app and serves everything on http://localhost:8787. Open that address in
Chrome, allow the microphone and press Start.

Stick to http://localhost:8787, even though the server's log line says `http://127.0.0.1:8787/`.
The browser treats the two as different sites, each with its own microphone permission, installed
app and remembered theme.

The server also starts without keys, but then the partner can't talk.
`curl http://localhost:8787/api/health` shows which keys the server found.

Your data lives in `~/Library/Application Support/Triolingo`: the SQLite database `triolingo.db`,
your recordings in `audio/` and the pronunciation model in `models/`. To keep it somewhere else, set
`TRIOLINGO_DATA_DIR` in `.env` to an absolute path.

Recordings are 16 kHz mono WAV files, about 1.9 MB a minute or 38 MB for a 20-minute conversation,
and they stay until you delete all practice data in Settings.

Your keys stay on the server, which listens on 127.0.0.1 only and turns away requests whose Host or
Origin isn't its own.

## Features

### The conversation

- Six languages: English, Spanish, French, German, Italian and Dutch. The partner sticks to the
  language you practise, unless you ask it for a word.
- Make the partner your own: its name, its voice (Deepgram Aura-2, with a sample you can play), its
  speed (English and Spanish voices only), its personality (friendly, curious, playful or direct)
  and its patience, which is how long it waits when you pause.
- Gentle corrections: the partner never stops you to point out a mistake. Instead it says your idea
  back the right way as part of its reply: never, once or twice a conversation, or every few turns
  at most.
- Memory: it remembers what you tell it and brings it up in later conversations.
- Practice goals: it quietly steers the talk towards one or two mistake patterns from your earlier
  conversations, so you get to use those structures again.
- Tell it a bit about yourself, your level (or let it estimate one) and what you're practising for,
  give it a topic or a situation to act out, like ordering at a café, and choose who speaks first.
- Hold Space to think, and the partner waits until you let go. If you stop on "and" or "um", it
  waits a little longer by itself.
- Talk over the partner and it stops. Afterwards it remembers only the part of its reply you
  actually heard.
- Subtitles for both of you, which you can switch off mid-conversation, and a timer for 5, 10, 15
  or 20 minutes. The partner wraps up as time runs out.

### Feedback after each conversation

When you end a conversation, the server transcribes your recording again with word timings and
Claude writes the feedback:

- a short summary, and how the task went if your topic set one, like a job interview
- what went well, with quotes
- what to work on, each point with a tip
- your mistakes with corrections and short explanations, and a play button for your own words
- "Say it more naturally": a few of your sentences the way a native speaker would say them
- for English, a pronunciation check (see [below](#pronunciation-check-english))
- your numbers next to your average from the 14 days before: speaking pace, words between pauses,
  mid-sentence and long pauses, filler words (English), mistakes per 100 words, vocabulary range
  and answer length
- a few things to try next time

The feedback can be written in any of 14 languages, and it can list only the mistakes that matter
or every slip too, marked as minor.

![The top of a feedback report: a summary, What went well, What to work on, and two mistakes with their corrections, the first with a play button](docs/images/report.png)

### Stats

For each language, over 7, 30 or 90 days or all time:

- headline numbers: conversations, minutes spoken and average pace, each compared with the period
  before, plus your day streak
- a progress chart for the measure you pick, with each conversation as a dot and the average of the
  last three as a line, or the same numbers as a table
- mistake patterns, grouped by the rule behind them and marked new, recurring, improving or
  mastered, with examples that link to their conversation
- for English, the sounds that came out differently, with the same four labels
- a practice calendar of the last 12 weeks
- your conversation history, each one with its report

### Settings and the rest

- Settings cover everything from the partner's voice to the microphone (with a level test) and the
  feedback language, and save as you change them.
- Light and dark themes, or follow the system, and a reduce motion switch on top of the system
  setting.
- Keyboard and screen-reader friendly: you can hold a whole conversation from the keyboard, status
  changes are announced, and the progress chart works with the arrow keys or as a table.
- Installable as an app in Chrome.
- One button deletes all practice data; your settings stay.

| Stats                                                                                                                     | Settings in the dark theme                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Stats for 30 days of English: four headline tiles and a chart of speaking pace per conversation](docs/images/stats.png) | ![The Partner settings in the dark theme: name, voice with a sample button, speaking speed, personality and patience](docs/images/settings.png) |

## Pronunciation check (English)

For English conversations, triolingo can check your sounds on your own computer. It needs Chrome
with WebGPU and its `shader-f16` feature, and a one-time setup:

```sh
bun run setup:model
```

This downloads the phoneme model into the data folder and checks it against its pinned sha256: an
fp16 ONNX export of wav2vec2-lv-60-espeak-cv-ft, 632 MB. Then turn on "Check my pronunciation" in
Settings, under Feedback.

The check runs in the background in the browser, between conversations, and never holds up the rest
of the feedback. When it's done, the report's Pronunciation section shows the sounds that came out
differently, weak syllables said in full, and words that were hard to make out, each with your own
audio. Stats adds two measures, correct sounds and full vowels in weak syllables, and a list of
sounds.

Two limits to keep in mind:

- The expected sounds come from espeak-ng (US English), which the server runs. So a common native
  variant can show up as a mix-up: trust a mix-up that keeps coming back more than a single word.
- The limits for flagging a sound were calibrated on synthetic American speech
  ([ADR-0003](docs/adr/0003-pronunciation-thresholds-from-synthetic-speech.md)) and still need a
  recheck on real recordings.

## Install it as an app

With the server running, open http://localhost:8787 in Chrome and use the install button in the
address bar. The installed app only opens while the server (or the launch agent below) is running,
and it's tied to that exact address.

## Start it at login (optional)

If you'd rather not run `bun start` yourself, a launch agent can keep the server running. It's
opt-in, after `bun install`:

```sh
bun run launch-agent:install
```

This builds the web app, writes `~/Library/LaunchAgents/com.triolingo.server.plist` and serves
port 8787 now and at every login. If the server crashes, launchd starts it again (at most once every
10 seconds).

What to expect:

- macOS shows a "Background Items Added" notice and lists it under Login Items, by the name
  that signed bun (Jarred Sumner) rather than as triolingo.
- If the repo is in Documents, Desktop, Downloads or iCloud Drive, macOS asks whether bun may access
  files in that folder. Allow it (System Settings > Privacy & Security > Files & Folders) or keep
  the repo somewhere else. Otherwise the launch agent can't read the code or `.env` and keeps retrying.
- The launch agent reads only the root `.env`. Run the install again after you edit `.env`, and after
  every pull and `bun install`: it rebuilds the web app and restarts the server. If the bootstrap
  step fails right after a reinstall, run it once more.
- While it's installed, it owns port 8787: `bun start` fails, and the proxy in `bun run dev` talks to
  the installed, possibly older server. Uninstall it first:

  ```sh
  bun run launch-agent:uninstall
  ```

- Uninstall it before you move or delete the repo folder.
- Its log is `~/Library/Logs/Triolingo/server.log`, with both stdout and stderr. It's never rotated
  and safe to delete.
- Your data stays in the data folder after an uninstall.

## Development

```sh
bun run dev
```

This starts the server on 8787, restarting it when the code changes, and Vite on
http://localhost:5173, which passes `/api` and the WebSockets on to the server. For another Vite
port, set `TRIOLINGO_WEB_PORT` in your shell or in the root `.env`, not in `.env.local` or
`.env.[mode]`: Vite would read those, but the server wouldn't, and it needs the same value because
its Host/Origin check trusts only that port. If the port is taken, Vite stops instead of moving to
another one.

```sh
bun run check
```

This runs the typecheck, oxlint, oxfmt, a check that the code has no comments, `bun test` for the
packages, the server and the scripts, and Vitest for the web app.

```sh
bun run e2e
```

This runs the Playwright tests in Chrome, in two projects:

- "mocked" builds the web app and serves it with `vite preview` on port 4173, with the API and the
  Deepgram sockets mocked at the edge of the page.
- "full stack" runs the real server code on port 4174 with a temporary data folder and stand-ins
  for the paid services, and walks one conversation from the first word to the report and Stats. It
  also checks that Chrome can install the app.

Playwright starts both servers on every run, so ports 4173 and 4174 must be free. The build
replaces `apps/web/dist`, which is also what `bun start` and the launch agent serve, so a triolingo
tab that's open during a run may need a reload afterwards.
`bunx playwright test --project="full stack"` in `apps/web` runs only the second project, and
`bunx playwright test journey` runs only the conversation journey.

## How it works

```mermaid
flowchart LR
  subgraph chrome["Chrome"]
    subgraph machine["Conversation machine (XState)"]
      speaker["Speaker<br>Aura socket and player"]
      mic["Microphone worklet<br>16 kHz, records the whole talk"]
      sse["Reply stream (SSE)"]
    end
    worker["Pronunciation worker<br>onnxruntime-web on WebGPU<br>wav2vec2 phone model"]
  end

  subgraph server["Local server: Bun + Hono on 127.0.0.1"]
    relay["WebSocket relay"]
    reply["Reply route"]
    queue["Analysis queue in SQLite<br>silences, fluency measures,<br>mistake patterns, memory, level"]
    checks["Pronunciation checks<br>expected phones from espeak-ng"]
    files["Web app and model file"]
  end

  subgraph deepgram["Deepgram"]
    flux["Flux<br>live recognition, end of turn"]
    aura["Aura-2<br>the voice"]
    nova["nova-3<br>transcription with word timings"]
  end

  subgraph anthropic["Anthropic"]
    sonnet["Claude Sonnet 5.5<br>the partner"]
    opus["Claude Opus 5.5<br>the feedback, as structured output"]
  end

  data[("Data folder<br>SQLite, recordings, model")]

  mic <-->|"audio, end of turn"| relay
  speaker <-->|"sentences, voice"| relay
  sse <-->|"your turn, the reply"| reply
  mic -->|"recording at the end"| queue
  worker <-->|"model"| files
  worker <-->|"phones, your audio, the result"| checks
  relay <--> flux
  relay <--> aura
  reply <--> sonnet
  reply <--> data
  queue <--> nova
  queue <--> opus
  queue <--> data
  checks <--> data
  files <--> data
```

During a conversation, everything that has to be fast happens in the browser. The microphone
worklet sends 16 kHz audio to Flux through the server's relay, and Flux sends back what it heard and
when your turn ends. The conversation machine then asks the server for a reply, which streams in
from Claude Sonnet 5.5 as server-sent events, and hands it to Aura-2 sentence by sentence. The
player plays the voice as it arrives.

When the conversation ends, the browser uploads the whole recording and the server queues an
analysis: Deepgram nova-3 transcribes the recording again with word timings, silence detection
tightens the word boundaries, the fluency measures are computed, and Claude Opus 5.5 writes the
feedback as structured output. The same step updates your mistake patterns, what the partner
remembers and your estimated level.

If the pronunciation check is on (English only), the browser takes over once the transcript is
ready: it fetches the model file, the expected phones and your audio from the server, runs the phone
model in a worker and sends the result back.

### Key decisions

- **The voice loop runs in the browser, with Deepgram behind a local relay.** The server opens both
  Deepgram sockets with the key and passes the frames through, so the key never reaches the page,
  and any Deepgram key works ([ADR-0001](docs/adr/0001-deepgram-through-a-local-relay.md)).
- **Flux decides when your turn ends.** English uses Flux's English model, the other five languages
  its multilingual model with a language hint. The patience setting picks the end-of-turn threshold
  and timeout (Normal 0.7 and 4 s, Patient 0.8 and 7 s, Very patient 0.9 and 12 s). Holding Space
  keeps the turn open, a turn that ends on a comma or a word like "and" or "um" waits 2 s more, and
  a barge-in needs two recognised words, so a single "mm" doesn't stop the partner.
- **Replies are spoken while Claude is still writing.** The page splits the streamed text into
  sentences and sends each one to Aura-2 as soon as it's complete; the first one is flushed at once.
- **The analysis runs on the server, in a queue that survives restarts.** Jobs live in SQLite, the
  server picks up unfinished ones when it starts, and a failed analysis can be retried from the
  report.
- **Pronunciation never holds up the feedback.** Claude never sees it and the review doesn't wait
  for it: once the transcript is ready, the browser checks the sounds on its own, with
  onnxruntime-web on WebGPU in a fresh worker for each check
  ([ADR-0002](docs/adr/0002-phoneme-model-on-webgpu.md),
  [ADR-0003](docs/adr/0003-pronunciation-thresholds-from-synthetic-speech.md)).
- **One set of Zod contracts.** `packages/shared` defines settings, sessions, reply events, the
  review and the report for both the server and the web app, and the JSON schema Claude fills in for
  the feedback is built from the same Zod schema.
- **A manifest without a service worker.** That's enough for Chrome to install the app, and there's
  nothing to do offline anyway: every screen needs the local server.

## Latency, stated plainly

The goal was 1.5 s from Flux's end of turn to the partner's first sound, and the app isn't there
yet. These numbers come from three test conversations with the real services (two in English, one
in Spanish), with synthetic speech fed through a fake microphone and a VPN in the way, over 12 plain
learner lines.

From the moment Flux ended a turn to the partner's first sound took a median of 1.87 s, and 3.43 s
at the 90th percentile.

Where that time goes: the app's own hops add about 10 ms in total. Claude's first characters arrive
0.8–1.1 s after the request (the median per conversation), and the rest of the reply comes in
bursts, so the first full sentence is ready at a median of 1.57 s. Aura-2's first audio follows
0.28–0.31 s after that sentence is sent.

Before all that, Flux has to decide that you've finished. It ended the turn a median of 1.56 s
after the learner stopped talking: 1.85 s in English with the patience on Patient (the default),
1.69 s in English on Normal and 0.90 s in Spanish on Patient.

So from the moment you stop talking, the partner starts talking a median of 3.4 s later (5.3 s at
the 90th percentile).

A VPN adds to every one of these network hops.

## Good to know

- Headphones work best. Chrome's echo cancellation is on, but if the partner's voice reaches the
  microphone anyway, two recognised words are enough to make it stop mid-sentence.
- The feedback can only judge what speech recognition heard. Recognition sometimes fixes a mistake
  on its own (in testing, "I eated" came back as "I ate", so the feedback never saw it), and
  sometimes it mishears correct speech.
- The theme and the reduce motion choice are also remembered in this browser, so a reload starts
  with them before the server answers.
- Chrome is the target. Safari, for one, would need HTTP 206 range responses to play the mistake
  clips, and the server doesn't send them.

## Tech stack

- **Runtime and tooling:** Bun 1.4 (runtime, package manager and test runner), TypeScript 7.0,
  oxlint 1.87, oxfmt 0.72
- **Server:** Hono 4.13, Drizzle ORM 0.45 on Bun's SQLite, Zod 4.6, the Anthropic SDK 0.131, and
  espeak-ng built with Emscripten (`@echogarden/espeak-ng-emscripten` 0.3.5)
- **Web:** React 19.3 with the React Compiler, Vite 8.3, TanStack Router 1.170 and TanStack Query
  5.104, XState 5.33, Tailwind CSS 4.3, Base UI 1.8, GSAP 3.15 for the partner, d3-scale and
  d3-shape for the charts, onnxruntime-web 1.30
- **Tests:** `bun test`, Vitest 5.0 with Testing Library, Playwright 1.63
- **Services:** Claude Sonnet 5.5 and Claude Opus 5.5 from Anthropic; Flux, Aura-2 and nova-3 from
  Deepgram

## Project layout

- [`apps/web`](apps/web): the React app, with the conversation machine, the report, Stats, Settings
  and the pronunciation worker
- [`apps/server`](apps/server): the Bun + Hono server, with the Deepgram relay, the replies, the
  analysis queue, and the SQLite schema and migrations
- [`packages/shared`](packages/shared): the Zod contracts both sides use, plus small pure helpers
  such as the WAV encoder and the maths behind Stats
- [`packages/pronunciation`](packages/pronunciation): pronunciation scoring in plain TypeScript,
  from CTC alignment to a verdict for each phone and the sounds that came out differently
- [`scripts`](scripts): the launch agent and the no-comments check
- [`tools/reference`](tools/reference): the exporter that produced reference numbers from an
  earlier Python version of the app, for the differential tests
- [`docs/adr`](docs/adr): the architecture decision records

## License

Not chosen yet. The pronunciation check uses an espeak-ng build that is GPL-3.0, so the license will
have to be GPL-compatible.
