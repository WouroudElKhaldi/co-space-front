import { revalidatePath } from "next/cache";

/**
 * The public pages are kept ready and remade at most once a minute. After a change people should see at once
 * (a new theme, an approved space, an edited floor plan) this asks for fresh ones on the next visit.
 */
export function refreshPublicPages() {
  try {
    revalidatePath("/", "layout");
  } catch {
    // Outside a running site (tests, scripts) there are no kept pages.
  }
}

/** Writes that change what a visitor sees. Bookings are left out: the plan always asks for free seats live. */
const SHOWS = /^\/api\/v1\/(admin\/(settings|spaces)|studio\/spaces\/[^/]+(\/(submit|floors|photos|closures).*)?$|spaces(\/[^/]+\/events)?$|events|reviews|bookings\/[^/]+\/review$)/;
export const changesPublicPages = (method: string, path: string) => method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && SHOWS.test(path);
