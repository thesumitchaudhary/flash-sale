import { createServer } from "node:http";
import app from "./app.js";
import prisma from "./config/database.js";
import { env } from "./config/env.js";
import { redis } from "./config/redis.js";
import {
  recoverReservations,
  startReservationRecoveryJob,
  stopReservationRecoveryJob,
} from "./jobs/reservation-recovery.job.js";
import { closeReservationQueue } from "./queues/reservation.queue.js";
import { closeSocket, initSocket } from "./sockets/socket.js";
import {
  closeReservationWorker,
  reservationWorker,
} from "./workers/reservation.worker.js";

const server = createServer(app);
initSocket(server);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down`);

  stopReservationRecoveryJob();

  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });

  await closeReservationWorker();
  await closeReservationQueue();
  await closeSocket();
  await redis.quit();
  await prisma.$disconnect();
}

const startServer = async () => {
  try {
    await prisma.$connect();
    console.log("PostgreSQL connected successfully");

    await redis.ping();
    console.log("Redis connected successfully");

    await reservationWorker.waitUntilReady();
    await recoverReservations();
    startReservationRecoveryJob();
    console.log("Reservation worker and recovery job started");

    server.listen(env.port, env.host, () => {
      console.log(`Server running on http://${env.host}:${env.port}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

process.on("SIGINT", () => {
  void shutdown("SIGINT").finally(() => process.exit(0));
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM").finally(() => process.exit(0));
});

startServer();
