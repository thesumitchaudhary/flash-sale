import { useEffect } from "react";
import { ProductCard } from "../components/ProductCard";
import { ReservationCard } from "../components/ReservationCard";
import { StatusMessage } from "../components/StatusMessage";
import { UserSelector } from "../components/UserSelector";
import { useCountdown } from "../hooks/useCountdown";
import { useReservation } from "../hooks/useReservation";
import { useSocket } from "../hooks/useSocket";

export function FlashSale() {
  const {
    users,
    selectedUserId,
    setSelectedUserId,
    product,
    reservation,
    setReservation,
    applyProduct,
    loading,
    actionLoading,
    error,
    success,
    reserve,
    pay,
    refreshAuthoritativeState,
  } = useReservation();

  const remainingSeconds = useCountdown(
    reservation?.status === "ACTIVE" ? reservation.expiresAt : null,
  );

  const connected = useSocket({
    onStockUpdated: applyProduct,
    onReservationCreated: (incoming) => {
      if (incoming.userId === selectedUserId) {
        setReservation(incoming);
      }
    },
    onReservationExpired: (incoming) => {
      if (incoming.userId === selectedUserId) {
        setReservation(incoming);
      }
    },
    onOrderConfirmed: (order) => {
      if (order.userId === selectedUserId) {
        setReservation((current) =>
          current && current.id === order.reservationId
            ? { ...current, status: "CONFIRMED" }
            : current,
        );
      }
    },
    onReconnect: () => {
      void refreshAuthoritativeState(selectedUserId);
    },
  });

  useEffect(() => {
    if (reservation?.status === "ACTIVE" && remainingSeconds === 0) {
      void refreshAuthoritativeState(selectedUserId);
    }
  }, [
    remainingSeconds,
    refreshAuthoritativeState,
    reservation?.status,
    selectedUserId,
  ]);

  const soldOut = (product?.availableStock ?? 0) <= 0;
  const hasActiveReservation =
    reservation?.status === "ACTIVE" && remainingSeconds > 0;
  const confirmed = reservation?.status === "CONFIRMED";
  const expired =
    reservation?.status === "EXPIRED" ||
    (reservation?.status === "ACTIVE" && remainingSeconds <= 0);
  const canReserve = !hasActiveReservation && !soldOut;
  const reserveLabel =
    confirmed || expired ? "Reserve again" : "Reserve one unit";

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.12),_transparent_35%),linear-gradient(180deg,#020617,#0f172a)] px-4 py-8 text-slate-100">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-amber-300">
              Live inventory
            </p>
            <h2 className="text-2xl font-semibold text-white">
              Flash Sale Arena
            </h2>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                connected ? "bg-emerald-400" : "bg-rose-400"
              }`}
            />
            {connected ? "Live connection" : "Reconnecting"}
          </div>
        </header>

        {loading || !product ? (
          <div className="rounded-3xl border border-white/10 bg-white/5 p-10 text-center text-slate-300">
            Loading flash sale...
          </div>
        ) : (
          <>
            <ProductCard product={product} />

            <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="space-y-4 rounded-[2rem] border border-white/10 bg-slate-900/70 p-6">
                <UserSelector
                  users={users}
                  value={selectedUserId}
                  disabled={actionLoading}
                  onChange={setSelectedUserId}
                />

                {confirmed ? (
                  <StatusMessage
                    tone="success"
                    message="Confirmed: this reservation is paid. You can reserve another unit if stock remains."
                  />
                ) : null}

                {expired ? (
                  <StatusMessage
                    tone="info"
                    message="Expired: the reserved unit was released back to stock."
                  />
                ) : null}

                {soldOut && !hasActiveReservation ? (
                  <StatusMessage
                    tone="error"
                    message="Sold out: all units are reserved or already purchased."
                  />
                ) : null}

                {canReserve ? (
                  <button
                    type="button"
                    onClick={() => void reserve()}
                    disabled={actionLoading}
                    className="w-full rounded-xl bg-amber-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {actionLoading ? "Reserving..." : reserveLabel}
                  </button>
                ) : null}

                {error ? <StatusMessage tone="error" message={error} /> : null}
                {success ? (
                  <StatusMessage tone="success" message={success} />
                ) : null}
              </div>

              <div>
                {reservation ? (
                  <ReservationCard
                    reservation={reservation}
                    remainingSeconds={remainingSeconds}
                    paying={actionLoading}
                    onPay={() => void pay()}
                  />
                ) : (
                  <div className="rounded-[2rem] border border-dashed border-white/15 bg-white/5 p-8 text-slate-300">
                    Select a user and reserve a unit to start the 2-minute
                    checkout window.
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
