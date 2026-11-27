/** Wrap an async function so callers can tell whether a newer call started after theirs. */
export function latestOnly(fn) {
  let counter = 0;
  return async (...args) => {
    const id = ++counter;
    const value = await fn(...args);
    return { stale: id !== counter, value };
  };
}
