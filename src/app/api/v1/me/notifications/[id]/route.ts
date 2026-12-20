import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { markOneRead } from "@/features/notifications/service";

export const PATCH = route(async (request, context) => json(await markOneRead(await requireUser(request), z.string().uuid().parse((await routeParams(context)).id))));
