import { json, requireUser, route } from "@/lib/http";
import { adminStats } from "@/features/admin/service";

export const GET = route(async (request) => json(await adminStats({ user: await requireUser(request) })));
