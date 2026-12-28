/** Dates are UTC calendar days, YYYY-MM-DD, so they compare as strings. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Rejects days that roll over, such as 30 February.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export type DateRange = { startDate: string; endDate: string };

/** Both ends are inclusive, so sharing a single day counts. */
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
