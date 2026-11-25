const dayMs = 86_400_000;
const wibOffset = 7 * 60 * 60 * 1000;
const formatWib = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: '2-digit', month: 'long', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatInvitationDate(value: string) {
  return formatWib.format(new Date(value)) + ' WIB';
}

// Add one calendar month in WIB, clamping to the last day of shorter months.
export function invitationPeriodEnd(publishedAt: string) {
  const local = new Date(Date.parse(publishedAt) + wibOffset);
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
  local.setUTCDate(Math.min(day, lastDay));
  return new Date(local.getTime() - wibOffset).toISOString();
}

export function invitationPeriod(publishedAt: string | null, status: 'ASSIGNED' | 'LIVE' | 'EXPIRED', now: number) {
  const end = publishedAt ? invitationPeriodEnd(publishedAt) : null;
  const days = end ? Math.floor((Date.parse(end) + wibOffset) / dayMs) - Math.floor((now + wibOffset) / dayMs) : null;
  if (status === 'EXPIRED' || (days !== null && days <= 0)) {
    return { end, days, tone: 'ended', label: 'Masa berakhir' } as const;
  }
  if (status !== 'LIVE' || days === null) {
    return { end, days, tone: 'unknown', label: 'Belum tersedia' } as const;
  }
  return { end, days, tone: days >= 20 ? 'safe' : 'warning', label: days + ' hari lagi' } as const;
}
