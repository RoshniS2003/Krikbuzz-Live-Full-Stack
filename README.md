
# Krikbuzz Live

A full-stack cricket match centre featuring a simulated T20 match, live ball-by-ball updates, match predictions, leaderboard, fan chat, and AI-powered Ask the Match.

## Project Links

- **GitHub Repository:** https://github.com/RoshniS2003/Krikbuzz-Live-Full-Stack
- **Live Demo:** https://krikbuzz-live-deploy-sigma.vercel.app
- **Backend API:** https://krikbuzz-live-api-gb7b.onrender.com
- **Backend Health Check:** https://krikbuzz-live-api-gb7b.onrender.com/api/health

> **Note:** This project currently uses a simulated/demo T20 match. It does not provide official live cricket scores.

## Features

- Simulated T20 cricket match.
- Live ball-by-ball updates using WebSockets.
- Match predictions.
- Leaderboard.
- Fan chat.
- Ask the Match feature.
- Gemini-powered AI question classification and commentary when configured.
- AI timeout and fallback handling.
- Match state recovery after backend restart.
- WebSocket replay for reconnecting clients.
- Duplicate and sequence-gap handling.

## Tech Stack

### Frontend
- React.js
- Vite
- JavaScript
- CSS

### Backend
- Node.js
- Express.js
- MongoDB
- Mongoose
- JWT Authentication
- WebSockets (`ws`)
- Google Gemini API

## Project Structure

```text
Krikbuzz-Live-Full-Stack/
├── client/                 # React + Vite frontend
├── server/
│   └── src/
│       ├── index.js        # Backend entry point
│       ├── config.js       # Environment configuration
│       ├── models.js       # MongoDB models
│       ├── auth.js         # Authentication and authorization
│       ├── engine.js       # Match simulation engine
│       ├── hub.js          # WebSocket handling and replay
│       ├── ai.js           # Gemini integration
│       └── ask.js          # Ask the Match logic
├── README.md
└── architecture.md
```

## Run Locally

### Requirements

- Node.js 22 or newer
- npm
- MongoDB database or MongoDB Atlas

### 1. Clone the Repository

```bash
git clone https://github.com/RoshniS2003/Krikbuzz-Live-Full-Stack.git
cd Krikbuzz-Live-Full-Stack
```

### 2. Install Backend Dependencies

```bash
cd server
npm install
```

### 3. Configure Environment Variables

Create a `.env` file inside the `server/` directory.

```env
PORT=4000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_long_random_secret
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_gemini_model_name
```

Use the exact variable names and defaults defined in `server/src/config.js`.

Gemini configuration is optional if you want to run without Gemini-powered features.

**Important:** Never upload your `.env` file, database credentials, or API keys to GitHub.

### 4. Start the Backend

From the `server/` directory:

```bash
npm start
```

Wait until the backend reports that the API is running.

### 5. Start the Frontend

Open a second VS Code terminal:

```bash
cd client
npm install
npm run dev
```

Open the local URL printed by Vite, usually:

http://localhost:5173

Make sure the frontend API and WebSocket configuration points to your local backend.

## Backend Health Check

The deployed backend provides a health-check endpoint:

https://krikbuzz-live-api-gb7b.onrender.com/api/health

**Expected Response:**

```json
{
  "status": "ok"
}
```

This confirms that the backend health endpoint is responding successfully.

## Environment Variables

| Variable | Purpose |
|---|---|
| `PORT` | Backend server port |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | JWT signing secret |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Gemini model identifier |
| `NODE_ENV` | Runtime environment |

Check `server/src/config.js` for the exact required variables and defaults.

## Deployment

### Frontend — Vercel

- Root Directory: `client`
- Build Command: `npm run build`
- Output Directory: `dist`

**Live URL:** https://krikbuzz-live-deploy-sigma.vercel.app

### Backend — Render

- Service: `krikbuzz-live-api`
- Start Command: `npm run start`
- Health Check Path: `/api/health`

**Live URL:** https://krikbuzz-live-api-gb7b.onrender.com

Configure the required environment variables in the Render dashboard, including:

- `MONGODB_URI`
- `JWT_SECRET`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `NODE_ENV=production`

The frontend and backend are deployed separately. The frontend must use the correct production API and WebSocket URLs.

## AI Integration

Krikbuzz Live integrates Google Gemini for supported AI features.

- Gemini classifies supported Ask the Match questions.
- Numerical match information comes from database queries.
- Commentary containing numbers that are not present in the delivery is rejected.
- Every AI request has a timeout.
- Fallback responses are used when AI requests fail or time out.
- Commentary generation runs asynchronously and does not block the match engine.

### Gemini Configuration

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_gemini_model_name
```

The backend startup log has reported:

```text
Gemini AI: ON
```

This confirms that Gemini configuration was detected at startup. Actual AI responses still depend on API availability, model access, and quota.

## Architecture Highlights

- Pure-function match simulator.
- Database-backed match state recovery.
- Unique match sequence numbers.
- Queue-based ball and prediction processing.
- WebSocket live updates.
- Replay support for reconnecting clients.
- Duplicate and sequence-gap handling.
- Database-grounded AI match answers.
- AI timeout and fallback mechanisms.

For detailed technical information, see [architecture.md](architecture.md).

## Database

The application uses MongoDB with the following collections:

| Collection | Purpose |
|---|---|
| `users` | User accounts |
| `matches` | Match information and state |
| `balls` | Ball-by-ball match history |
| `predictions` | User match predictions |
| `chatmessages` | Fan chat messages |

Important database constraints include:

- Unique email for users.
- Unique `matchId + seq` for balls.
- Unique `userId + matchId + cycle + innings + over` for predictions.

## Verification

After deployment, verify the following:

1. Frontend loads successfully.
2. Backend health endpoint returns `{"status":"ok"}`.
3. Match simulation and ball updates work.
4. WebSocket connection and replay work.
5. Authentication works.
6. Predictions and leaderboard work.
7. Fan chat works.
8. Ask the Match works.
9. Gemini-powered responses work with valid API credentials.

## Security

- Never commit `.env` files.
- Never expose Gemini API keys in frontend code.
- Use a strong and unique JWT secret.
- Keep database credentials private.
- Validate user input on the backend.

## Limitations

- The match is simulated, not an official live cricket feed.
- Gemini depends on external API availability and quota.
- Redis Pub/Sub scaling is not implemented.
- Multi-instance simulator coordination is not implemented.
- Shared rate limiting and distributed caching are not implemented.

## Future Improvements

- Redis Pub/Sub for multi-instance WebSocket broadcasting.
- Shared rate limiting.
- Recent-ball caching.
- Improved match analytics.
- Additional AI-powered match insights.

## Author

**Roshni Sahu**

- GitHub: https://github.com/RoshniS2003
