import { useEffect, useRef, useState } from 'react';

export function useThrottle(value, intervalMs = 300) {
  const [throttledValue, setThrottledValue] = useState(value);
  const lastUpdatedRef = useRef(0);

  useEffect(() => {
    const now = Date.now();
    const elapsed = now - lastUpdatedRef.current;

    if (elapsed >= intervalMs) {
      lastUpdatedRef.current = now;
      setThrottledValue(value);
      return undefined;
    }

    const timerId = setTimeout(() => {
      lastUpdatedRef.current = Date.now();
      setThrottledValue(value);
    }, intervalMs - elapsed);

    return () => clearTimeout(timerId);
  }, [value, intervalMs]);

  return throttledValue;
}
