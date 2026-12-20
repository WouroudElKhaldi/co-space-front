import { clientIp, getUser, json, parseBody, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { contactBody } from "@/features/enquiries/schema";
import { sendEnquiry } from "@/features/enquiries/service";

export const POST = route(async (request) => {
  // Open to everyone, so it is limited hard: per address and per hour.
  await rateLimit(`contact:${clientIp(request)}`, { windowSeconds: 3600, max: 5 });
  const user = await getUser(request);
  const body = await parseBody(request, contactBody);
  return json(await sendEnquiry({ user, body }), 201);
});
