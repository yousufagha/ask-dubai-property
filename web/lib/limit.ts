/**
 * Runs at most `max` tasks at once. The rest wait in the order they arrived, and a finishing
 * task hands its place straight to the next one, so a newcomer can't slip in between.
 */
export function limiter(max: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function <T>(task: () => PromiseLike<T>): Promise<T> {
    if (running < max) running++;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
