import { Worker } from "bullmq";
import { createRedisConnection } from "../config/redis.js";
import {
  RESERVATION_EXPIRATION_JOB,
  RESERVATION_QUEUE_NAME,
} from "../constants/reservation.constants.js";
import { reservationService } from "../modules/reservation/reservation.service.js";
import type { ReservationExpirationJob } from "../queues/reservation.queue.js";

const connection = createRedisConnection();

export const reservationWorker = new Worker<ReservationExpirationJob>(
  RESERVATION_QUEUE_NAME,
  async (job) => {
    if (job.name !== RESERVATION_EXPIRATION_JOB) {
      return;
    }

    await reservationService.expireReservation(job.data.reservationId);
  },
  {
    connection,
    concurrency: 5,
  },
);

reservationWorker.on("failed", (job, error) => {
  console.error(
    `Reservation expiration job ${job?.id ?? "unknown"} failed:`,
    error,
  );
});

export async function closeReservationWorker(): Promise<void> {
  await reservationWorker.close();
  await connection.quit();
}
