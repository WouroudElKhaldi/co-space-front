import { json, parseQuery, requireUser, route } from "@/lib/http";
import { listPeople, listPeopleQuery } from "@/features/admin/people";

export const GET = route(async (request) => json(await listPeople({ user: await requireUser(request), query: parseQuery(request, listPeopleQuery) })));
