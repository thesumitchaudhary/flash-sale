import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not defined`);
  }
  return value;
}

function optionalNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseOrigins(value: string): string[] {
  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: optionalNumber("PORT", 5000),
  host: process.env.HOST ?? "0.0.0.0",
  databaseUrl: required("DATABASE_URL"),
  redisUrl: process.env.REDIS_URL,
  redisHost: process.env.REDIS_HOST ?? "127.0.0.1",
  redisPort: optionalNumber("REDIS_PORT", 6379),
  redisPassword: process.env.REDIS_PASSWORD,
  redisTls: process.env.REDIS_TLS === "true",
  frontendUrl,
  frontendOrigins: parseOrigins(frontendUrl),
  reservationTtlSeconds: optionalNumber("RESERVATION_TTL_SECONDS", 120),
  recoveryIntervalMs: optionalNumber("RECOVERY_INTERVAL_MS", 10_000),
  simulateQueueFailure: process.env.SIMULATE_QUEUE_FAILURE === "true",
};
