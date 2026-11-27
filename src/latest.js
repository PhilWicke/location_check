/** Wrap an async function so callers can tell whether a newer call started after theirs. */
export function latestOnly(fn) {
  let counter = 0;
  return async (...args) => {
    const id = ++counter;
    const value = await fn(...args);
    return { stale: id !== counter, value };
  };
}

/** For multi-step work: start() returns an id; isCurrent(id) is false once a newer run started. */
export function createRunGuard() {
  let current = 0;
  return { start: () => ++current, isCurrent: id => id === current };
}
