/** "09:30" for an instant, on the wall clock of a time zone. */
export const clockOf = (instant: string, timeZone: string) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant));
