import { json, route } from "@/lib/http";
import { getSiteSettings } from "@/features/settings/service";

// Open to everyone: the look of the site is not a secret, and the page needs it before anyone signs in.
export const GET = route(async () => json(await getSiteSettings()));
