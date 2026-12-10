import type { ThemeContent } from '@/themes/contract';

const jakartaMonth = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jakarta',
  calendar: 'gregory',
  year: 'numeric',
  month: 'numeric',
});

// Work with UTC calendar dates after selecting the current month in Jakarta.
function nextMonthLastSunday(now: Date): string {
  const parts = jakartaMonth.formatToParts(now);
  const year = Number(parts.find(part => part.type === 'year')?.value);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const lastDay = new Date(Date.UTC(year, month + 1, 0));
  lastDay.setUTCDate(lastDay.getUTCDate() - lastDay.getUTCDay());
  return lastDay.toISOString().slice(0, 10);
}

/** Only for rendering public demo invitations; never persist the result. */
export function withDemoEventDates(content: ThemeContent, now = new Date()): ThemeContent {
  const date = nextMonthLastSunday(now);
  return {
    ...content,
    events: content.events.map(event => ({ ...event, date })),
  };
}
