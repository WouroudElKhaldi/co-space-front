import type { EventItem } from "./types";

const TZ = "Asia/Beirut";
const tag = (locale: string) => (locale === "ar" ? "ar-LB-u-nu-latn" : "en-GB");

export const timeOf = (iso: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
export const weekday = (iso: string, locale: string, long = false) => new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, weekday: long ? "long" : "short" }).format(new Date(iso));
export const monthName = (iso: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, month: "short" }).format(new Date(iso));
export const dayNumber = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric" }).format(new Date(iso)));
export const monthTitle = (month: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}-01T12:00:00Z`));
export const dayTitle = (day: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: "UTC", weekday: "long", month: "short" }).format(new Date(`${day}T12:00:00Z`));

export const titleOf = (e: EventItem, locale: string) => (locale === "ar" && e.titleAr) || e.title;
export const bodyOf = (e: EventItem, locale: string) => (locale === "ar" && e.descriptionAr) || e.description;
export const cityOf = (e: EventItem, locale: string) => (locale === "ar" ? e.city.nameAr : e.city.nameEn);

/** How full the event is, 0 to 100. */
export const fill = (e: EventItem) => Math.min(100, Math.round((e.seatsTaken / Math.max(1, e.capacity)) * 100));

/** The first and last Beirut day of a month, and the weekday (Monday = 0) the first falls on. */
export function monthShape(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  return { first: `${month}-01`, last: `${month}-${String(length).padStart(2, "0")}`, length, offset };
}

export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Today's date in Beirut as YYYY-MM-DD. */
export const todayInBeirut = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
