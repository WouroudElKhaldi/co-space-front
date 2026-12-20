// Drizzle wraps the driver's error, so the Postgres error code can be a few levels down.
function pgCode(error: unknown): string | undefined {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

/** An EXCLUDE constraint refused an overlap (two bookings for the same place and time). */
export const isOverlapError = (error: unknown) => pgCode(error) === "23P01";
/** A unique constraint refused a second copy. */
export const isUniqueViolation = (error: unknown) => pgCode(error) === "23505";

/** The name of the constraint a database error is about, when it has one. */
export function constraintName(error: unknown): string | undefined {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    const name = (e as { constraint?: unknown }).constraint;
    if (typeof name === "string") return name;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}
