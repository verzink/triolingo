# 1. Reach Deepgram through a local relay

Date: 2026-10-07

## Status

Accepted

## Context

The browser streams the microphone to Deepgram Flux for transcription and end-of-turn detection and
plays the partner's voice from Aura-2. A page can't set an `Authorization` header on a WebSocket.
The only way it can authenticate is a credential sent as a subprotocol. The plan was for the
browser to open both sockets itself with `["bearer", token]`, using short-lived tokens that a
`POST /api/deepgram/token` endpoint mints with Deepgram's `POST /v1/auth/grant`. A relay was the
fallback.

A spike in Chrome 154 and Bun 1.4.2 found:

- `/v1/auth/grant` answers 403 "Insufficient permissions" for the key in use. Minting tokens needs a
  key with Member rights, and the bearer path went untried.
- `["token", apiKey]` works for both sockets, but it hands the long-lived key to the page.
- A relay on the Bun server ran the whole loop in headless Chrome with a fake microphone. End of
  speech to end of turn took 1.55-1.60 s, end of turn to the first audio of a canned reply
  285-359 ms, StartOfTurn to stopped playback about 30 ms and `Clear` to `Cleared` about 200 ms.
  The local hop adds well under a millisecond. These numbers include a VPN with 0.2-0.7 s round
  trips.

## Decision

The browser talks to Deepgram through two WebSocket routes on the local server, one for Flux and
one for Aura. The server opens the upstream sockets with `Authorization: Token <key>`, passes on an
allow-list of query parameters and forwards frames both ways unchanged. No tokens are minted and
the key never reaches the page. The planned `POST /api/deepgram/token` endpoint is dropped.

## Consequences

- Any Deepgram key works, and nobody has to create one with extra rights.
- Anyone who can reach the relay can use the key. The server listens on 127.0.0.1 only and the
  relay accepts only its own origin (browsers apply no CORS rules to WebSockets).
- The browser's `open` fires within milliseconds, but Deepgram took 0.5-3.1 s to accept. Until then
  the relay buffers browser frames, and the client waits for Flux `Connected` and Aura `Metadata`.
- Flux ends with 1005, and drops show up as 1006 (or 1015 after a TLS failure). None of these can go
  in a close frame. The relay sends 1000 for 1005 and 1014 (bad gateway) for the others, with the
  upstream code in the reason.
- Idle Aura sockets were still open after 130 s but dropped at 600 s (Deepgram or the VPN, unclear
  which), so the speaker reopens Aura as soon as the relay reports the drop.
- One more moving part, but it lives in the Bun server that runs anyway.
- Going direct later would take a key with Member rights for `/v1/auth/grant` (documented, not
  tested) and a test of bearer tokens on both sockets.
