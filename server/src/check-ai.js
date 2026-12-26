// Run with: npm run ai:check   (one real call to Gemini using server/.env)
import { GoogleGenAI } from '@google/genai';
import { config } from './config.js';

if (!config.geminiKey || !config.geminiModel) {
  console.error('FAIL: set GEMINI_API_KEY and GEMINI_MODEL in server/.env');
  process.exit(1);
}
try {
  const ai = new GoogleGenAI({ apiKey: config.geminiKey });
  const res = await ai.models.generateContent({
    model: config.geminiModel,
    contents: 'Write one short cricket commentary line: Dev to Arjun, 4 runs.',
  });
  console.log('OK: Gemini replied ->', res.text);
} catch (e) {
  console.error('FAIL:', e.message);
  process.exit(1);
}
