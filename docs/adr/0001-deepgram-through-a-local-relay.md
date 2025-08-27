# 1. Reach Deepgram through a local relay

Date: 2026-10-07

## Status

Accepted

## Context

The browser records the microphone, streams it to Deepgram Flux for transcription and end-of-turn
detection, and plays the partner's voice from Aura-2. A page can't set an `Authorization` header on
a WebSocket, so it can only authenticate with a credential sent as a subprotocol. The plan was to
have our `POST /api/deepgram/token` mint short-lived tokens with Deepgram's `POST /v1/auth/grant`
and open both sockets straight from the browser with `["bearer", token]`, and to fall back to a
relay if that didn't work.

A spike in Chrome 154 and Bun 1.4.2 found:

- `/v1/auth/grant` answers 403 "Insufficient permissions" for our key. Minting tokens needs a key
  with Member rights, so the bearer path couldn't be tried at all.
- `["token", apiKey]` works for both sockets, but it hands the long-lived key to the page.
- A relay on our Bun server ran the whole loop in headless Chrome with a fake microphone: end of
  speech to end of turn 1.55–1.60 s, end of turn to the first audio of a canned reply 285–359 ms,
  StartOfTurn to stopped playback about 30 ms, `Clear` to `Cleared` about 200 ms. The local hop
  adds well under a millisecond. These numbers include a VPN with 0.2–0.7 s round trips.

## Decision

The browser talks to Deepgram through two WebSocket routes on our server, one for Flux and one for
Aura. The server opens the upstream sockets with `Authorization: Token <key>`, passes on an
allow-list of query parameters and forwards frames both ways unchanged. We don't mint tokens, and
the key never reaches the page. This replaces the planned `POST /api/deepgram/token` endpoint.

## Consequences

- Any Deepgram key works; nobody has to create one with extra rights.
- The relay uses our key for anyone who can reach it, so the server listens on 127.0.0.1 only, and
  the relay accepts only our own origin, because browsers apply no CORS rules to WebSockets.
- The browser's `open` fires within milliseconds, but Deepgram took 0.5–3.1 s to accept, so the
  relay buffers browser frames until then and the client waits for Flux `Connected` and Aura
  `Metadata`.
- Flux ends with 1005 and drops show up as 1006. Neither can go in a close frame, so the relay
  sends 1000 for 1005 and 1014 (bad gateway) for 1006, with the upstream code in the reason.
- Idle Aura sockets were still open after 130 s but dropped at 600 s (Deepgram or our VPN, we
  couldn't tell), so the speaker reopens Aura as soon as the relay reports the drop.
- One more moving part, but it lives in the Bun server we already run.
- If we ever want direct sockets, a key with Member rights should make `/v1/auth/grant` work (the
  docs say so; we couldn't check), and bearer tokens would need testing on both sockets first.
