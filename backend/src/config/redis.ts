import { Redis } from "ioredis";
import { env } from "./env.js";

function shouldUseTls(redisUrl?: string): boolean {
  if (env.redisTls) {
    return true;
  }
  if (!redisUrl) {
    return false;
  }
  return redisUrl.startsWith("rediss://") || redisUrl.includes("upstash.io");
}

export function createRedisConnection(): Redis {
  if (env.redisUrl) {
    return new Redis(env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      ...(shouldUseTls(env.redisUrl) ? { tls: {} } : {}),
    });
  }

  return new Redis({
    host: env.redisHost,
    port: env.redisPort,
    ...(env.redisPassword ? { password: env.redisPassword } : {}),
    ...(shouldUseTls() ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  });
}

export const redis = createRedisConnection();
