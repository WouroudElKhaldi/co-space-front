import { json, requireUser, route } from "@/lib/http";
import { savedSlugs } from "@/features/saved/service";

export const GET = route(async (request) => json(await savedSlugs(await requireUser(request))));
