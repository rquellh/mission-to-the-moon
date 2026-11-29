/**
 * The brief light on a button whose push worked. Each game lights its own
 * buttons; this keeps the timers, and stops them all when the sheet closes.
 */

/** How long a button stays lit, in milliseconds. */
const FIRE_MS = 180;

/**
 * Gives a function that lights a control for a moment (the `is-firing`
 * class). The timers still running are cleared when `signal` aborts.
 */
export function fireLights(signal: AbortSignal): (control: HTMLElement) => void {
  const lit = new Set<number>();
  signal.addEventListener('abort', () => {
    for (const timer of lit) window.clearTimeout(timer);
    lit.clear();
  });
  return (control) => {
    control.classList.add('is-firing');
    const timer = window.setTimeout(() => {
      control.classList.remove('is-firing');
      lit.delete(timer);
    }, FIRE_MS);
    lit.add(timer);
  };
}
