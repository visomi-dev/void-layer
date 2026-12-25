function pad(value: number) {
  return String(value).padStart(2, '0');
}

/**
 * The time left as `mm:ss`, or `h:mm:ss` from one hour on. A started second counts as whole,
 * so the countdown reads 00:00 only once nothing is left.
 */
export function formatRemaining(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(seconds / 3600);
  const clock = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;

  return hours > 0 ? `${hours}:${clock}` : clock;
}

/** How long until the countdown shows another second, or until the time is up. */
export function untilNextSecond(remainingMs: number): number {
  return remainingMs % 1000 || 1000;
}
