import { json, parseQuery, requireUser, route } from "@/lib/http";
import { listNotifications, listNotificationsQuery } from "@/features/notifications/service";

export const GET = route(async (request) => json(await listNotifications(await requireUser(request), parseQuery(request, listNotificationsQuery))));
