import { clientIp, errorResponse } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { registerClient, registerClientBody } from "@/features/mcp/oauth";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store" };

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

// Dynamic client registration: an AI app introduces itself and the addresses it may be sent back to.
export async function POST(request: Request) {
  try {
    await rateLimit(`oauth-register:${clientIp(request)}`, { windowSeconds: 3600, max: 20 });
    const parsed = registerClientBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "invalid_client_metadata", error_description: parsed.error.issues[0]?.message ?? "Invalid" }, { status: 400, headers: CORS });
    return Response.json(await registerClient(parsed.data), { status: 201, headers: CORS });
  } catch (error) {
    return errorResponse(error);
  }
}
