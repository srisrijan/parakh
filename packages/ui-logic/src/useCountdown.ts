import { useEffect, useRef, useState } from "react";

export interface UseCountdownOptions {
  onExpire?: () => void;
  intervalMs?: number;
}

/**
 * Ticks a remaining-seconds countdown. Uses only setInterval (available on
 * web and React Native), never a DOM or window API.
 */
export function useCountdown(totalSeconds: number, options: UseCountdownOptions = {}): number {
  const [remaining, setRemaining] = useState(totalSeconds);
  const onExpireRef = useRef(options.onExpire);
  onExpireRef.current = options.onExpire;

  useEffect(() => {
    setRemaining(totalSeconds);
  }, [totalSeconds]);

  useEffect(() => {
    if (remaining <= 0) {
      onExpireRef.current?.();
      return;
    }
    const id = setInterval(() => {
      setRemaining((prev) => Math.max(0, prev - 1));
    }, options.intervalMs ?? 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining > 0]);

  return remaining;
}
