import { z, ZodError } from "zod";
import { auth } from "./auth";
import { env } from "./env";
import { changesPublicPages, refreshPublicPages } from "./refresh";
import { AppError, forbidden, invalid, unauthenticated } from "./errors";

type RouteContext = { params?: Promise<Record<string, string>> };
type Handler = (request: Request, context: RouteContext) => Promise<Response>;

export type SessionUser = { id: string; name: string; email: string; role: "member" | "owner" | "admin"; locale: string };

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// A browser always sends Origin on a write. A write from another site is refused, on top of SameSite cookies.
function assertSameOrigin(request: Request) {
  if (SAFE_METHODS.has(request.method)) return;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env.BETTER_AUTH_URL).origin) throw forbidden("Cross-site request refused");
}

export const json = (body: unknown, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });

export function errorResponse(error: unknown): Response {
  if (error instanceof ZodError) {
    return json({ error: { code: "VALIDATION", message: "Invalid input", details: z.flattenError(error) } }, 400);
  }
  if (error instanceof AppError) {
    const retry = error.code === "RATE_LIMITED" && typeof error.details === "object" && error.details !== null && "retryAfterSeconds" in error.details;
    return json(
      { error: { code: error.code, message: error.message, details: error.details } },
      error.status,
      retry ? { "retry-after": String((error.details as { retryAfterSeconds: number }).retryAfterSeconds) } : undefined,
    );
  }
  // Anything unexpected is logged and never shown to the caller.
  console.error(error);
  return json({ error: { code: "INTERNAL", message: "Something went wrong" } }, 500);
}

/** Wraps a route: same-origin check, then the handler, and every error becomes the standard JSON error. */
export function route(handler: Handler): Handler {
  return async (request, context) => {
    try {
      assertSameOrigin(request);
      const response = await handler(request, context);
      if (response.ok && changesPublicPages(request.method, new URL(request.url).pathname)) refreshPublicPages();
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** The signed-in user from the session cookie, or null. The id always comes from here, never from the request body. */
export async function getUser(request: Request): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  const u = session.user as typeof session.user & { role?: string; locale?: string };
  return { id: u.id, name: u.name, email: u.email, role: (u.role as SessionUser["role"]) ?? "member", locale: u.locale ?? "en" };
}

export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getUser(request);
  if (!user) throw unauthenticated();
  return user;
}

export async function parseBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const body: unknown = await request.json().catch(() => {
    throw invalid("Request body must be JSON");
  });
  return schema.parse(body);
}

export function parseQuery<T extends z.ZodType>(request: Request, schema: T): z.infer<T> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

export async function routeParams(context: RouteContext): Promise<Record<string, string>> {
  return (await context.params) ?? {};
}

/** Cursor pagination: the cursor is the last row's sort key, so pages stay stable while rows are added. */
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function decodeCursor<T>(cursor: string | undefined, schema: z.ZodType<T>): T | undefined {
  if (!cursor) return undefined;
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
  } catch {
    throw invalid("Invalid cursor");
  }
}

/** The caller's address, for rate limits. Behind a proxy it comes from the forwarded header. */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
