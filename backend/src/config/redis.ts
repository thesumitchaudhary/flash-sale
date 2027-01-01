import { Redis } from "ioredis";
import { env } from "./env.js";

export function createRedisConnection(): Redis {
  if (env.redisUrl) {
    const useTls = env.redisUrl.startsWith("rediss://");
    return new Redis(env.redisUrl, {
      maxRetriesPerRequest: null,
      ...(useTls ? { tls: {} } : {}),
    });
  }

  return new Redis({
    host: env.redisHost,
    port: env.redisPort,
    ...(env.redisPassword ? { password: env.redisPassword } : {}),
    maxRetriesPerRequest: null,
  });
}

export const redis = createRedisConnection();
