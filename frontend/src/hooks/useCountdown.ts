import { useEffect, useState } from "react";

function getRemainingSeconds(expiresAt: string | null, now: number): number {
  if (!expiresAt) {
    return 0;
  }
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
}

export function useCountdown(expiresAt: string | null): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAt) {
      return;
    }

    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 250);

    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return getRemainingSeconds(expiresAt, now);
}
