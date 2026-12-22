import { clientIp, errorResponse } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { exchange, OAuthError, tokenBody } from "@/features/mcp/oauth";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store", Pragma: "no-cache" };

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

// Swaps an authorization code or a refresh token for tokens. Form encoded, as OAuth wants (JSON is accepted too).
export async function POST(request: Request) {
  try {
    await rateLimit(`oauth-token:${clientIp(request)}`, { windowSeconds: 60, max: 60 });
    const type = request.headers.get("content-type") ?? "";
    const raw = type.includes("application/json") ? await request.json().catch(() => null) : Object.fromEntries(new URLSearchParams(await request.text()));
    const parsed = tokenBody.safeParse(raw);
    if (!parsed.success) return Response.json({ error: "invalid_request", error_description: "Check grant_type and the other fields" }, { status: 400, headers: CORS });
    return Response.json(await exchange(parsed.data), { headers: CORS });
  } catch (error) {
    if (error instanceof OAuthError) return Response.json({ error: error.code, error_description: error.message }, { status: 400, headers: CORS });
    return errorResponse(error);
  }
}
