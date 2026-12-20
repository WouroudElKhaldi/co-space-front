import { describe, expect, it } from "vitest";
import { z } from "zod";
import { conflict, forbidden, rateLimited } from "./errors";
import { decodeCursor, encodeCursor, route } from "./http";

const call = (handler: Parameters<typeof route>[0], init?: RequestInit) =>
  route(handler)(new Request("http://localhost:3000/api/v1/x", init), {});

describe("route wrapper", () => {
  it("turns an app error into the standard JSON error", async () => {
    const response = await call(async () => {
      throw conflict("That seat was just taken");
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code: "CONFLICT", message: "That seat was just taken" } });
  });

  it("turns a validation error into 400 with details", async () => {
    const response = await call(async () => {
      z.object({ a: z.string() }).parse({});
      return Response.json({});
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION");
  });

  it("hides unexpected errors", async () => {
    const original = console.error;
    console.error = () => {};
    const response = await call(async () => {
      throw new Error("password is hunter2");
    });
    console.error = original;
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("hunter2");
  });

  it("sends retry-after on a rate limit", async () => {
    const response = await call(async () => {
      throw rateLimited(30);
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("30");
  });

  it("refuses a write that comes from another site", async () => {
    const response = await call(async () => Response.json({ ok: true }), { method: "POST", headers: { origin: "https://evil.example" } });
    expect(response.status).toBe(403);
  });

  it("lets a write from our own site through, and reads from anywhere", async () => {
    const own = await call(async () => Response.json({ ok: true }), { method: "POST", headers: { origin: "http://localhost:3000" } });
    expect(own.status).toBe(200);
    const read = await call(async () => Response.json({ ok: true }), { headers: { origin: "https://other.example" } });
    expect(read.status).toBe(200);
    expect(forbidden().status).toBe(403);
  });
});

describe("cursors", () => {
  const schema = z.object({ id: z.string() });
  it("round-trips and rejects junk", () => {
    expect(decodeCursor(encodeCursor({ id: "a" }), schema)).toEqual({ id: "a" });
    expect(() => decodeCursor("not-a-cursor", schema)).toThrow();
    expect(decodeCursor(undefined, schema)).toBeUndefined();
  });
});
