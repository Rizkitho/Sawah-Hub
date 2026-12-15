// Converting wall-clock times in a named time zone (Cairo, Kuwait) to UTC, daylight saving included.
function offsetMs(tz: string, utcMs: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(utcMs)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utcMs;
}
// date "YYYY-MM-DD", seconds since midnight → UTC ISO string
export function zonedToUtc(date: string, secondsOfDay: number, tz = 'Africa/Cairo'): string {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d) + secondsOfDay * 1000;
  let utc = guess - offsetMs(tz, guess);
  utc = guess - offsetMs(tz, utc);
  return new Date(utc).toISOString();
}
export const cairoDate = (iso: string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(iso));
export const cairoTime = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }) : '');
export const cairoDateTime = (iso: string | null) => (iso ? `${cairoDate(iso)} ${cairoTime(iso)}` : '');
export const kuwaitDateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kuwait', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
