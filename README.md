# Krikbuzz Live

Live cricket match centre with AI: simulated T20 match (`demo`), live ball feed over WebSocket,
predictions, leaderboard, fan chat and Ask the Match.

## Run in VS Code
1. Install **Node.js 22 or newer** (https://nodejs.org).
2. Unzip, then in VS Code: **File > Open Folder > krikbuzz-live**.
3. Open the terminal (**Terminal > New Terminal**) and run:

```
npm install
npm run dev
```

4. Open http://localhost:5173

No `.env` is needed to start. The **first run downloads MongoDB** (large file, needs internet), so
wait until you see `API running on http://localhost:4000`. Stop with `Ctrl + C`.

## Optional settings
Copy `server/.env.example` to `server/.env`.

| Setting | Effect |
|---|---|
| `MONGODB_URI` | Use MongoDB Atlas instead of the local database |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Turn on AI (both needed; key and model name from Google AI Studio) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Create an admin, who sees the "bowl one ball" button |
| `JWT_SECRET` | Keeps you logged in across restarts. Required in production |

Without Gemini, commentary uses templates, Ask the Match uses keyword matching and chat
moderation uses a small blocklist.

## Deploy (one Render service = one live link)
The server serves the website, `/api` and `/ws` from the same URL. Vercel is not needed.

1. **MongoDB Atlas:** create a free cluster and a database user. Under Network Access allow `0.0.0.0/0`.
   Copy the connection string and add `/krikbuzz` before the `?`.
2. **GitHub:** push this folder to a new **public** repository. Never commit `server/.env`.
3. **Render:** New > Web Service > your repository.
   - Root directory: leave empty
   - Build command: `npm install --include=dev && npm run build`
   - Start command: `npm start`
   - Health check path: `/api/health`
4. Environment variables on Render:

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas connection string |
| `JWT_SECRET` | long random text (40+ characters) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | from Google AI Studio |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your admin login (8+ characters) |
| `MONGOMS_DISABLE_POSTINSTALL` | `1` (skips the local database download) |

5. **Stay awake:** a free Render service sleeps after 15 minutes without traffic. Use a paid instance,
   or set an uptime monitor (for example UptimeRobot) to call `https://YOUR-APP.onrender.com/api/health`
   every 5-10 minutes. Keep it running until 31 January 2027.
6. **Check in an incognito window:** `/api/health`, live balls, signup, prediction, chat, Ask.

## Tests
`npm test` runs 19 tests: scoring, simulator, auth and roles, predictions, leaderboard, restart,
50 WebSocket clients, replay, chat limits, Ask the Match, and AI commentary with fallback
(against a fake Gemini server). `npm run ai:check` makes one real Gemini call with your key.

## Problems
- **MongoDB download or start fails:** create a free Atlas cluster and set `MONGODB_URI`.
  On Windows the local database may need the Microsoft Visual C++ Redistributable.
- **Port already in use:** close the other terminal running the app.

## Status and limitations
- Not deployed. Live URL: [add]
- Gemini features have **not been tested** with a real API key.
- Not built: Redis scaling, AI innings summary, push notifications, PWA/offline, voice.
- Rate limits and the commentary cache are in memory, so they suit one server only.
- Ask the Match covers the current innings and a fixed set of question types.
- Only the newest 250,000 balls (about 7 days) are kept, so `since` cannot reach older ones.
