import { useEffect, useState } from "react";

/**
 * Simulates a short service fetch so loading and skeleton states are
 * exercised consistently without delaying real interactions.
 */
export function usePageReady(delay = 280): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), delay);
    return () => window.clearTimeout(timer);
  }, [delay]);

  return ready;
}
