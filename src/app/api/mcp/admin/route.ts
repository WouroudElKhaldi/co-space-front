import { clientIp } from "@/lib/http";
import { authenticateKey } from "@/features/mcp/auth";
import { adminServer } from "@/features/mcp/tools";
import { mcpEndpoint, methodNotAllowed } from "@/features/mcp/http";

export const POST = (request: Request) =>
  mcpEndpoint(request, { key: `mcp-admin:${clientIp(request)}`, max: 120 }, (body) => adminServer(body, () => authenticateKey(request, "admin")));
export const GET = methodNotAllowed;
