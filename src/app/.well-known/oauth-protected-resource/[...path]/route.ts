import { env } from "@/lib/env";

const SERVERS = ["api/mcp", "api/mcp/admin"];

// Tells an AI app which sign-in server protects an MCP address.
export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join("/");
  if (!SERVERS.includes(path)) return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  const site = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return Response.json({ resource: `${site}/${path}`, authorization_servers: [site], bearer_methods_supported: ["header"], scopes_supported: ["read", "write"] }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
