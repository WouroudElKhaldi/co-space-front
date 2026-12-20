import { json, requireUser, route } from "@/lib/http";
import { mySpaces } from "@/features/listing/service";

export const GET = route(async (request) => json(await mySpaces(await requireUser(request))));
