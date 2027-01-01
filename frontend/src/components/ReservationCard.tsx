import type { Reservation } from "../types/reservation.types";
import { CountdownTimer } from "./CountdownTimer";

type ReservationCardProps = {
  reservation: Reservation;
  remainingSeconds: number;
  paying: boolean;
  onPay: () => void;
};

export function ReservationCard({
  reservation,
  remainingSeconds,
  paying,
  onPay,
}: ReservationCardProps) {
  const expired = reservation.status === "EXPIRED" || remainingSeconds <= 0;
  const confirmed = reservation.status === "CONFIRMED";

  return (
    <div className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
            Reservation
          </p>
          <p className="mt-1 font-medium text-white">
            {confirmed ? "Confirmed" : expired ? "Expired" : "Reserved for you"}
          </p>
        </div>
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-200">
          {reservation.id.slice(0, 8)}
        </span>
      </div>

      {!confirmed && !expired ? (
        <CountdownTimer remainingSeconds={remainingSeconds} />
      ) : null}

      {reservation.status === "ACTIVE" && remainingSeconds > 0 ? (
        <button
          type="button"
          onClick={onPay}
          disabled={paying}
          className="w-full rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {paying ? "Processing payment..." : "Pay now"}
        </button>
      ) : null}
    </div>
  );
}
