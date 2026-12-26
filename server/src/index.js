import http from 'node:http';
import { config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { attachHub } from './hub.js';
import { initEngine, startSimulator } from './engine.js';
import { seedAdmin } from './auth.js';
import { aiEnabled } from './ai.js';

await connectDb();
await seedAdmin();
await initEngine();

const server = http.createServer(createApp());
attachHub(server);
server.listen(config.port, () => {
  console.log(`API running on http://localhost:${config.port}`);
  console.log(aiEnabled ? 'Gemini AI: ON' : 'Gemini AI: OFF (set GEMINI_API_KEY and GEMINI_MODEL in server/.env)');
  startSimulator(config.ballIntervalMs);
});
