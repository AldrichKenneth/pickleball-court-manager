// Reads environment variables once. Values come from .env via `node --env-file=.env`.
const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pickleball_manager',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresHours: Number(process.env.JWT_EXPIRES_HOURS) || 12,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};

env.isProd = env.nodeEnv === 'production';

const HOW_TO_MAKE_A_SECRET = `Generate one with:\n  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"\nthen put it in server/.env as JWT_SECRET=...`;

// Refuses to start with a missing, short or copy-pasted example secret: anyone who knows the example value
// (it is public in .env.example) could forge a login cookie.
export function assertEnv() {
  if (!env.jwtSecret || env.jwtSecret.length < 16) {
    throw new Error(`JWT_SECRET is missing or too short. Copy .env.example to .env and set it. ${HOW_TO_MAKE_A_SECRET}`);
  }
  if (env.jwtSecret.toLowerCase().startsWith('change-me')) {
    throw new Error(`JWT_SECRET is still the example value from .env.example, which is public. ${HOW_TO_MAKE_A_SECRET}`);
  }
}

export default env;
