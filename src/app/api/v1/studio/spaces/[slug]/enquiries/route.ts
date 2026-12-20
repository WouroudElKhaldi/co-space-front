import { json, parseQuery, requireUser, route, routeParams } from "@/lib/http";
import { listEnquiriesQuery } from "@/features/enquiries/schema";
import { listSpaceEnquiries } from "@/features/enquiries/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await listSpaceEnquiries({ user, slug: slug!, query: parseQuery(request, listEnquiriesQuery) }));
});
