/** Offset of a time zone from UTC at a given moment, in milliseconds. */
function offset(at: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - at;
}

/** The instant when it is `hour` o'clock on `date` (YYYY-MM-DD) in `tz`, as an ISO string. */
export function zonedIso(date: string, hour: number, tz: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, Math.floor(hour), Math.round((hour % 1) * 60));
  return new Date(guess - offset(guess, tz)).toISOString();
}

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const today = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
export const hh = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;
/** Weekday of a YYYY-MM-DD date, 0 = Sunday. */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Opening and closing hour on a date, or null when closed. Weekdays are stored 0 to 6 from Sunday (7 also means Sunday). */
export function hoursOn(date: string, rows: { weekday: number; opensAt: string; closesAt: string }[]) {
  const d = weekdayOf(date);
  const row = rows.find((r) => r.weekday === d || (d === 0 && r.weekday === 7));
  if (!row) return null;
  const n = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;
  return { opens: n(row.opensAt), closes: n(row.closesAt) };
}

/** The next full hour in `tz`, as an hour of the day (a time at 10:20 gives 11). */
export function nextHour(tz: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  return Number(parts.find((p) => p.type === "hour")!.value) + 1;
}
