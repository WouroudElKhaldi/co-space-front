import { clientIp, json, parseBody, parseQuery, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { requireMode } from "@/features/account/mode";
import { createSpaceOrDraftBody } from "@/features/listing/schema";
import { createSpaceOrDraft } from "@/features/listing/service";
import { listSpacesQuery } from "@/features/spaces/schema";
import { listSpaces } from "@/features/spaces/service";

export const GET = route(async (request) => {
  await rateLimit(`spaces:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  return json(await listSpaces(parseQuery(request, listSpacesQuery)));
});

// Listing a space: it waits for an admin before anyone else can see it.
export const POST = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`list-space:${user.id}`, { windowSeconds: 3600, max: 10 });
  await requireMode(user.id, "hosting");
  return json(await createSpaceOrDraft({ user, body: await parseBody(request, createSpaceOrDraftBody) }), 201);
});
