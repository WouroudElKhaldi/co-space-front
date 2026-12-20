/** The calendar day ("2026-12-20") of an instant on the wall clock of a time zone. */
export function dayIn(timeZone: string, instant: Date | number = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** A calendar day moved by whole days; noon in UTC keeps it clear of any clock change. */
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
