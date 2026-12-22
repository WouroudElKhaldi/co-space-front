import { clientIp } from "@/lib/http";
import { authenticateKey } from "@/features/mcp/auth";
import { ownerServer } from "@/features/mcp/tools";
import { mcpEndpoint, methodNotAllowed } from "@/features/mcp/http";

export const POST = (request: Request) =>
  mcpEndpoint(request, { key: `mcp:${clientIp(request)}`, max: 120 }, (body) => ownerServer(body, () => authenticateKey(request, "space")));
export const GET = methodNotAllowed;
