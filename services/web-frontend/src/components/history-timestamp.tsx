const date = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric',
});
const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function HistoryTimestamp({ value }: { value?: string | null }) {
  if (!value) return 'Tidak tercatat';
  const timestamp = new Date(value);
  return <time dateTime={value}>{date.format(timestamp)} · {time.format(timestamp)} WIB</time>;
}
