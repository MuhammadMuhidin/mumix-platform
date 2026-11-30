// A package is expressed in whole days. Extend from the existing expiry if still active.
export function extendSubscription(now: Date, previousEnd: Date | null, durationDays: number): Date {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3660 ||
      !Number.isFinite(now.getTime()) || (previousEnd !== null && !Number.isFinite(previousEnd.getTime()))) throw new RangeError("Invalid subscription period");
  return new Date(Math.max(now.getTime(), previousEnd?.getTime() ?? 0) + durationDays * 86_400_000);
}
