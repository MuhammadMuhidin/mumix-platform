// One calendar month from publication, in WIB (UTC+07:00), preserving the local time.
export function invitationDeadline(publishedAt: Date): Date {
  const offset = 7 * 60 * 60 * 1000;
  const local = new Date(publishedAt.getTime() + offset);
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
  local.setUTCDate(Math.min(day, lastDay));
  return new Date(local.getTime() - offset);
}
