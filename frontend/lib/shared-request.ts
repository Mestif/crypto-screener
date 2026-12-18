export function shareRequest<T>(start: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  let users = 0;
  let settled = false;
  const result = Promise.resolve().then(() => start(controller.signal)).finally(() => { settled = true; });

  return {
    signal: controller.signal,
    result,
    wait(signal?: AbortSignal): Promise<T> {
      signal?.throwIfAborted();
      users++;
      return new Promise<T>((resolve, reject) => {
        let done = false;
        const release = () => {
          if (done) return false;
          done = true;
          signal?.removeEventListener("abort", abort);
          if (--users === 0 && !settled) controller.abort();
          return true;
        };
        const abort = () => { if (release()) reject(signal!.reason); };
        signal?.addEventListener("abort", abort, { once: true });
        void result.then(value => { if (release()) resolve(value); }, error => { if (release()) reject(error); });
      });
    }
  };
}
