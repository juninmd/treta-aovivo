/** How long typing must stop before a request goes out. */
export const TYPING_PAUSE_MS = 600;

/**
 * Runs `task` once nothing changed for `ms`. The returned function cancels it, whether it is
 * still waiting or already running (through the signal): call it before scheduling the next one.
 */
export function afterPause(task: (signal: AbortSignal) => unknown, ms = TYPING_PAUSE_MS): () => void {
  const controller = new AbortController();
  const timer = setTimeout(() => task(controller.signal), ms);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
