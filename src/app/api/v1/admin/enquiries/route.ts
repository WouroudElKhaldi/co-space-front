import { json, parseQuery, requireUser, route } from "@/lib/http";
import { listEnquiriesQuery } from "@/features/enquiries/schema";
import { listTeamEnquiries } from "@/features/enquiries/service";

export const GET = route(async (request) => {
  const user = await requireUser(request);
  return json(await listTeamEnquiries({ user, query: parseQuery(request, listEnquiriesQuery) }));
});
