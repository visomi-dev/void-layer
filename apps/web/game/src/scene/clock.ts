/** The last time a `Date` can tell, well within the safe integers that the journey rules take. */
const LATEST_TIME = 8_640_000_000_000_000;

/**
 * A device clock reading as the journey rules take it: a whole number of milliseconds from
 * 0 on. A clock set before 1970, or one that tells nothing usable, reads as 0 instead of
 * making the rules throw.
 */
export function clockTime(reading: number): number {
  return Number.isFinite(reading) ? Math.min(LATEST_TIME, Math.max(0, Math.trunc(reading))) : 0;
}
