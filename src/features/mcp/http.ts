import { env } from "@/lib/env";
import { clientIp, errorResponse } from "@/lib/http";
import { McpAuthError } from "@/lib/mcp";
import { rateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };

/** One MCP endpoint: reads the JSON-RPC body, runs the server, and answers with JSON (or 202 when there is nothing to say). */
// Points an AI app at the sign-in server, so it can start the OAuth flow on its own.
const challenge = (request: Request) => `Bearer realm="cospace", resource_metadata="${env.BETTER_AUTH_URL.replace(/\/$/, "")}/.well-known/oauth-protected-resource${new URL(request.url).pathname}"`;

export async function mcpEndpoint(request: Request, limit: { key: string; max: number }, serve: (body: unknown) => Promise<unknown>) {
  try {
    await rateLimit(limit.key, { windowSeconds: 60, max: limit.max });
    const text = await request.text();
    if (text.length > 100_000) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, { status: 413, headers: NO_STORE });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: NO_STORE });
    }
    const answer = await serve(body);
    if (answer === null) return new Response(null, { status: 202, headers: NO_STORE });
    return Response.json(answer, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof McpAuthError) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Use a valid key: Authorization: Bearer <key>" } }, { status: 401, headers: { ...NO_STORE, "WWW-Authenticate": challenge(request) } });
    return errorResponse(error);
  }
}

export const methodNotAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export { clientIp };
