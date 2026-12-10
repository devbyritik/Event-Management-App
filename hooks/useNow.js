import { useEffect, useState } from 'react';

// Current time that re-renders every `intervalMs` — keeps "live / ended"
// labels correct without calling Date.now() during render.
export default function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
