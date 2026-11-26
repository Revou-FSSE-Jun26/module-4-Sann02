export function createConcurrencyLimiter(limit: number) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Concurrency limit must be a positive integer');
  let active = 0;
  const waiters: Array<() => void> = [];

  async function acquire(): Promise<void> {
    if (active < limit) {
      active++;
      return;
    }
    await new Promise<void>((resolve) => waiters.push(resolve));
  }

  function release(): void {
    const next = waiters.shift();
    if (next) next();
    else active--;
  }

  return async function run<T>(operation: () => Promise<T>): Promise<T> {
    await acquire();
    try {
      return await operation();
    } finally {
      release();
    }
  };
}
