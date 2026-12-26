import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from './config.js';
import { models } from './models.js';

export async function connectDb() {
  let uri = config.mongoUri;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = fileURLToPath(new URL('../.data', import.meta.url));
    fs.mkdirSync(dbPath, { recursive: true });
    console.log('MONGODB_URI is empty: starting a local MongoDB (first run downloads it, please wait)...');
    const local = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } });
    uri = local.getUri('krikbuzz');
  }
  await mongoose.connect(uri);
  await Promise.all(Object.values(models).map((m) => m.init())); // build unique indexes
}
