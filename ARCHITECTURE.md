# Architecture

```
React (Vite) --REST /api--> Express ----> services ----> MongoDB
      ^                        |             ^              |
      +------ WebSocket /ws ---+ hub <--- engine <--- simulator
                                             |
                                          Gemini (async, optional)
```

## Ball flow (`server/src/engine.js`)
The simulator is a pure function: previous ball in, next ball out. Each ball stores the match state
after it (`after`), so a restart continues from the last saved ball. One queue creates balls and
accepts predictions, so `seq` has no duplicates and an over cannot start while a prediction is saved.
Order: save, broadcast, commentary (not awaited), settle predictions.

## Replay (`server/src/hub.js`)
A new socket joins the room and buffers live messages, then reads `seq > since` from the database,
sends it, and flushes the buffer while skipping balls already sent. The client ignores old numbers
and reconnects if it sees a gap.

## Data
`users` (unique email), `matches`, `balls` (unique matchId + seq), `predictions`
(unique userId + matchId + cycle + innings + over), `chatmessages`.
`cycle` counts match loops; `seq` never resets.

## AI (`server/src/ai.js`, `ask.js`)
Gemini only classifies questions; numbers come from database queries. Commentary lines with numbers
that are not in the delivery are rejected. Every AI call has a timeout and a fallback.

## API
Contract endpoints as specified. Extras added: `GET /api/auth/me`, `GET /api/matches/:id/chat`.
Extra WebSocket message types: `chat`, `commentary`.

## Scaling (not built)
Run one simulator, share events through Redis Pub/Sub, move rate limits to Redis, cache recent balls.
