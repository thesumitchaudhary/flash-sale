import { env } from "../config/env.js";
import { reservationRepository } from "../modules/reservation/reservation.repository.js";
import { reservationService } from "../modules/reservation/reservation.service.js";
import {
  reservationQueue,
  scheduleReservationExpiration,
} from "../queues/reservation.queue.js";

let recoveryTimer: NodeJS.Timeout | null = null;
let recoveryRunning = false;

export async function recoverReservations(): Promise<void> {
  if (recoveryRunning) {
    return;
  }

  recoveryRunning = true;

  try {
    const overdue = await reservationRepository.findOverdueActive();
    for (const reservation of overdue) {
      try {
        await reservationService.expireReservation(reservation.id);
      } catch (error) {
        console.error(
          `Failed to recover overdue reservation ${reservation.id}:`,
          error,
        );
      }
    }

    const active = await reservationRepository.findActive();
    for (const reservation of active) {
      const existingJob = await reservationQueue.getJob(reservation.id);
      if (!existingJob) {
        try {
          await scheduleReservationExpiration(
            reservation.id,
            reservation.expiresAt,
          );
        } catch (error) {
          console.error(
            `Failed to reschedule reservation ${reservation.id}:`,
            error,
          );
        }
      }
    }
  } finally {
    recoveryRunning = false;
  }
}

export function startReservationRecoveryJob(): void {
  if (recoveryTimer) {
    return;
  }

  recoveryTimer = setInterval(() => {
    void recoverReservations();
  }, env.recoveryIntervalMs);
}

export function stopReservationRecoveryJob(): void {
  if (!recoveryTimer) {
    return;
  }

  clearInterval(recoveryTimer);
  recoveryTimer = null;
}
