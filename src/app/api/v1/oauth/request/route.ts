import { json, parseQuery, requireUser, route } from "@/lib/http";
import { describeRequest, requestQuery } from "@/features/mcp/oauth";

export const GET = route(async (request) => json(await describeRequest({ user: await requireUser(request), query: parseQuery(request, requestQuery) })));
