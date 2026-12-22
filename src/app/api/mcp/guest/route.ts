import { clientIp } from "@/lib/http";
import { guestServer } from "@/features/mcp/tools";
import { mcpEndpoint, methodNotAllowed } from "@/features/mcp/http";

export const POST = (request: Request) => mcpEndpoint(request, { key: `mcp-guest:${clientIp(request)}`, max: 60 }, guestServer);
export const GET = methodNotAllowed;
