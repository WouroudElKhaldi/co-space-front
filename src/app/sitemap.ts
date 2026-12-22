import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { routing } from "@/i18n/routing";
import { listSpacesQuery } from "@/features/spaces/schema";
import { listSpaces } from "@/features/spaces/service";

export const dynamic = "force-dynamic";

const PAGES = ["", "/spaces", "/events", "/owners", "/about", "/contact", "/assistant", "/privacy"];

/** Every public page in both languages; each entry points at its twin so search engines pair them. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = [...PAGES];
  let cursor: string | undefined;
  do {
    const page = await listSpaces(listSpacesQuery.parse({ limit: 50, cursor }));
    paths.push(...page.items.map((s) => `/spaces/${s.slug}`));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return paths.map((path) => ({
    url: `${env.BETTER_AUTH_URL}/${routing.defaultLocale}${path}`,
    alternates: { languages: Object.fromEntries(routing.locales.map((l) => [l, `${env.BETTER_AUTH_URL}/${l}${path}`])) },
  }));
}
