import { invalid } from "@/lib/errors";
import { json, requireUser, route } from "@/lib/http";
import { markRead, readBody } from "@/features/notifications/service";

// With `ids`, those notifications; with no body at all, every unread one.
export const POST = route(async (request) => {
  const user = await requireUser(request);
  const text = (await request.text()).trim();
  if (!text) return json(await markRead(user));
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw invalid("Request body must be JSON");
  }
  return json(await markRead(user, readBody.parse(raw).ids));
});
