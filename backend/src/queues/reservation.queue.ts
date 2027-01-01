import { Queue } from "bullmq";
import { env } from "../config/env.js";
import { createRedisConnection } from "../config/redis.js";
import {
  RESERVATION_EXPIRATION_JOB,
  RESERVATION_QUEUE_NAME,
} from "../constants/reservation.constants.js";

export type ReservationExpirationJob = {
  reservationId: string;
};

const connection = createRedisConnection();

export const reservationQueue = new Queue<ReservationExpirationJob>(
  RESERVATION_QUEUE_NAME,
  {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: {
        type: "exponential",
        delay: 1000,
      },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  },
);

export async function scheduleReservationExpiration(
  reservationId: string,
  expiresAt: Date,
): Promise<void> {
  if (env.simulateQueueFailure) {
    throw new Error("Simulated queue scheduling failure");
  }

  const delay = Math.max(0, expiresAt.getTime() - Date.now());

  try {
    await reservationQueue.add(
      RESERVATION_EXPIRATION_JOB,
      { reservationId },
      {
        jobId: reservationId,
        delay,
      },
    );
  } catch (error) {
    const existing = await reservationQueue.getJob(reservationId);
    if (existing) {
      return;
    }
    throw error;
  }
}

export async function closeReservationQueue(): Promise<void> {
  await reservationQueue.close();
  await connection.quit();
}
