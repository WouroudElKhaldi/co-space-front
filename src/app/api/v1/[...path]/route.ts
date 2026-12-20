import { notFound } from "@/lib/errors";
import { errorResponse } from "@/lib/http";

// Any other path under /api/v1 answers in the same JSON shape as every other error, not with the HTML page.
const missing = () => errorResponse(notFound("No such endpoint"));
export const GET = missing;
export const POST = missing;
export const PUT = missing;
export const PATCH = missing;
export const DELETE = missing;
