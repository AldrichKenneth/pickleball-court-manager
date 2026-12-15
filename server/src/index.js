import mongoose from 'mongoose';
import env, { assertEnv } from './config/env.js';
import { createApp } from './app.js';
import Slot from './models/Slot.js';
import Reservation from './models/Reservation.js';

assertEnv();

try {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
} catch (err) {
  console.error('\nCould not connect to MongoDB at', env.mongoUri);
  console.error('Is the MongoDB service running? (Windows: Services -> MongoDB Server -> Start)\n');
  console.error(err.message);
  process.exit(1);
}

// Make sure the double-booking guard exists before accepting requests.
await Promise.all([Slot.init(), Reservation.init()]);

const app = createApp();
app.set('trust proxy', false); // set to 1 only when deployed behind a reverse proxy
app.listen(env.port, () => {
  console.log(`API running on http://localhost:${env.port}  (database: ${mongoose.connection.name})`);
});
