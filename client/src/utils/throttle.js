/**
 * Limit execution to at most once per `intervalMs` milliseconds.
 */
export function throttle(fn, intervalMs = 300) {
  let lastCallTime = 0;
  let trailingTimer = null;
  let lastArgs = null;

  function throttled(...args) {
    const now = Date.now();
    const remaining = intervalMs - (now - lastCallTime);

    if (remaining <= 0) {
      if (trailingTimer !== null) {
        clearTimeout(trailingTimer);
        trailingTimer = null;
      }
      lastCallTime = now;
      fn(...args);
      return;
    }

    lastArgs = args;
    if (trailingTimer === null) {
      trailingTimer = setTimeout(() => {
        lastCallTime = Date.now();
        trailingTimer = null;
        fn(...lastArgs);
      }, remaining);
    }
  }

  throttled.cancel = () => {
    if (trailingTimer !== null) {
      clearTimeout(trailingTimer);
      trailingTimer = null;
    }
  };

  return throttled;
}
