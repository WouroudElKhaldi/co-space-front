import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/en/studio", "/ar/studio", "/en/admin", "/ar/admin", "/en/account", "/ar/account", "/en/bookings", "/ar/bookings", "/en/notifications", "/ar/notifications"] },
    sitemap: `${env.BETTER_AUTH_URL}/sitemap.xml`,
  };
}
