import { z } from "zod";
import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { updateEnquiryBody } from "@/features/enquiries/schema";
import { setEnquiryStatus } from "@/features/enquiries/service";

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`enquiry:${user.id}`, { windowSeconds: 60, max: 60 });
  const id = z.string().uuid().parse((await routeParams(context)).id);
  const body = await parseBody(request, updateEnquiryBody);
  return json(await setEnquiryStatus({ user, id, status: body.status }));
});
