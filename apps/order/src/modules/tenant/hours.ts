export type OpeningHours = { weekday: number; openMinute: number; closeMinute: number; allDay: boolean };
// weekday: 0 Sunday .. 6 Saturday. Local weekday/minute are derived from outlet timezone at the server boundary.
export function isOpen(hours: readonly OpeningHours[], weekday: number, minute: number, paused: boolean): boolean {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || !Number.isInteger(minute) || minute < 0 || minute >= 1440) throw new RangeError("Invalid local time");
  if (paused) return false;
  for (const row of hours) {
    if (!Number.isInteger(row.weekday) || row.weekday < 0 || row.weekday > 6 ||
        !Number.isInteger(row.openMinute) || row.openMinute < 0 || row.openMinute >= 1440 ||
        !Number.isInteger(row.closeMinute) || row.closeMinute < 0 || row.closeMinute > 1440 ||
        (!row.allDay && row.openMinute === row.closeMinute)) throw new RangeError("Invalid opening hours");
    if (row.weekday === weekday) {
      if (row.allDay) return true;
      if (row.closeMinute > row.openMinute && minute >= row.openMinute && minute < row.closeMinute) return true;
      if (row.closeMinute < row.openMinute && minute >= row.openMinute) return true;
    }
    if (!row.allDay && row.weekday === (weekday + 6) % 7 && row.closeMinute < row.openMinute && minute < row.closeMinute) return true;
  }
  return false;
}
