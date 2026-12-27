
# Krikbuzz Live — System Architecture

## Overview

Krikbuzz Live is a full-stack cricket match centre featuring a simulated T20 match, live ball updates, predictions, leaderboard, fan chat, and optional Gemini-powered AI features.

## System Architecture

```text
React (Vite) --REST /api--> Express ----> services ----> MongoDB
      ^                        |             ^              |
      +------ WebSocket /ws ---+ hub <--- engine <--- simulator
                                             |
                                          Gemini (async, optional)
```

## Ball Flow (`server/src/engine.js`)

The simulator is a pure function: previous ball in, next ball out.

Each ball stores the match state after it (`after`), allowing the simulator to recover from the last saved ball after a restart.

A single queue handles ball creation and prediction submissions. This ensures:

- No duplicate `seq` values.
- An over cannot start while a prediction is being saved.
- Match state remains consistent during concurrent operations.

### Processing Order

1. Save the ball to MongoDB.
2. Broadcast the ball to connected clients.
3. Trigger commentary asynchronously without waiting.
4. Settle predictions.

## Replay (`server/src/hub.js`)

When a new WebSocket client connects:

1. The socket joins the match room.
2. Incoming live messages are temporarily buffered.
3. The server reads saved balls where `seq > since`.
4. Historical balls are sent to the client.
5. Buffered live messages are flushed, skipping balls already delivered.

The client ignores old sequence numbers and reconnects if it detects a sequence gap.

This prevents missing or duplicate ball updates during reconnection.

## Database

MongoDB collections:

| Collection | Purpose | Constraint |
|---|---|---|
| `users` | User accounts | Unique email |
| `matches` | Match information and state | Defined by schema |
| `balls` | Ball-by-ball match history | Unique `matchId + seq` |
| `predictions` | User match predictions | Unique `userId + matchId + cycle + innings + over` |
| `chatmessages` | Fan chat messages | Defined by schema |

### Sequence Handling

- `seq` is globally increasing within a match and never resets.
- `cycle` counts match loops.
- Prediction uniqueness includes `cycle`, `innings`, and `over`.
- Unique database indexes help prevent duplicate records.

## AI Integration (`server/src/ai.js`, `server/src/ask.js`)

Gemini integration is optional and asynchronous.

- Gemini classifies user questions.
- Numerical match information comes from MongoDB queries, not AI-generated guesses.
- Commentary containing numbers that are not present in the delivery is rejected.
- Every AI request has a timeout.
- Fallback responses are used when AI requests fail or time out.

This keeps match statistics grounded in stored match data and prevents AI failures from blocking the match engine.

## API

The application uses REST endpoints under `/api`.

Additional endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/auth/me` | Retrieves the current authenticated user |
| GET | `/api/matches/:id/chat` | Retrieves chat messages for a match |

The complete endpoint contract is defined by the backend implementation.

## WebSocket (`server/src/hub.js`)

WebSocket endpoint:

```text
/ws
```

Additional message types:

- `chat` — fan chat updates.
- `commentary` — match commentary updates.

The WebSocket hub also handles live ball updates and replay for reconnecting clients.

### Replay and Reliability

- New clients join the room before replay begins.
- Live messages are buffered during historical replay.
- Already-delivered sequence numbers are skipped.
- The client ignores old sequence numbers.
- The client reconnects when it detects a sequence gap.

## Deployment Architecture

```text
                 Browser
                    |
                    v
              React + Vite
                 Vercel
                    |
             REST / WebSocket
                    |
                    v
             Express Backend
                 Render
              /     |     \
             v      v      v
          MongoDB  Hub   Gemini
                    |
              Live Updates
```

### Production Services

| Component | Platform | URL |
|---|---|---|
| Frontend | Vercel | https://krikbuzz-live-deploy-sigma.vercel.app |
| Backend | Render | https://krikbuzz-live-api-gb7b.onrender.com |
| Health Check | Render | https://krikbuzz-live-api-gb7b.onrender.com/api/health |
| Source Code | GitHub | https://github.com/RoshniS2003/Krikbuzz-Live-Full-Stack |
| Database | MongoDB | Configured through backend environment variables |
| AI Provider | Google Gemini | Optional integration |

## Scaling — Not Built

The current architecture is designed around a single simulator/backend instance.

The following improvements are planned but not implemented:

- Run a single coordinated simulator across multiple backend instances.
- Use Redis Pub/Sub to share WebSocket events.
- Move rate-limit state to Redis.
- Cache recent balls for faster replay and recovery.

These improvements would be required for reliable horizontal scaling.

## Important Design Decisions

1. **Database-backed recovery:** The latest saved ball is the source for simulator recovery.
2. **Unique sequence numbers:** Database uniqueness prevents duplicate match sequences.
3. **Ordered processing:** A single queue coordinates ball creation and prediction submissions.
4. **Replay-safe WebSockets:** Buffering and sequence checks prevent missing or duplicate updates.
5. **Grounded AI responses:** Numerical match facts come from database queries.
6. **Graceful AI fallback:** AI timeouts do not block the match engine.
7. **Optional AI:** The match engine can continue operating without Gemini.

## Limitations

- The match is simulated, not an official live cricket data feed.
- Gemini features depend on API availability, configuration, and quota.
- Redis-based scaling is not implemented.
- Multi-instance simulator coordination is not implemented.
- The system's exact API schemas and database fields are defined by the current source code.
