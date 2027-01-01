import { formatCountdown } from "../utils/formatters";

type CountdownTimerProps = {
  remainingSeconds: number;
};

export function CountdownTimer({ remainingSeconds }: CountdownTimerProps) {
  const urgent = remainingSeconds <= 20;

  return (
    <div
      className={`rounded-2xl border px-4 py-3 ${
        urgent
          ? "border-rose-400/40 bg-rose-500/10 text-rose-100"
          : "border-amber-400/30 bg-amber-400/10 text-amber-100"
      }`}
    >
      <p className="text-xs uppercase tracking-[0.2em] opacity-80">
        Time remaining
      </p>
      <p className="mt-1 font-mono text-3xl font-semibold">
        {formatCountdown(remainingSeconds)}
      </p>
    </div>
  );
}
