import { json, parseQuery, requireUser, route } from "@/lib/http";
import { listSpacesQuery } from "@/features/spaces/schema";
import { listSaved } from "@/features/saved/service";

export const GET = route(async (request) => {
  const user = await requireUser(request);
  return json(await listSaved(user, parseQuery(request, listSpacesQuery)));
});
