import { json, parseQuery, requireUser, route } from "@/lib/http";
import { listSpacesAdminQuery, listSpacesForAdmin } from "@/features/approvals/service";

export const GET = route(async (request) => json(await listSpacesForAdmin({ user: await requireUser(request), query: parseQuery(request, listSpacesAdminQuery) })));
