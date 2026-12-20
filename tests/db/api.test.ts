import { describe, expect, it } from "vitest";
import { GET as cron } from "@/app/api/cron/expire-holds/route";
import { POST as createBookingRoute, GET as listBookingsRoute } from "@/app/api/v1/bookings/route";
import { GET as spacesRoute } from "@/app/api/v1/spaces/route";
import { GET as spaceRoute } from "@/app/api/v1/spaces/[slug]/route";
import { POST as rsvpRoute } from "@/app/api/v1/events/[id]/rsvp/route";
import { GET as eventsRoute } from "@/app/api/v1/events/route";
import { POST as decisionRoute } from "@/app/api/v1/bookings/[id]/decision/route";

// The HTTP layer: status codes and the standard error shape, with no session.
const url = (path: string) => `http://localhost:3000${path}`;
const params = (value: Record<string, string>) => ({ params: Promise.resolve(value) });
const body = (b: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", origin: "http://localhost:3000", ...headers },
  body: JSON.stringify(b),
});

describe("HTTP", () => {
  it("lists spaces for anyone, in the standard shape", async () => {
    const response = await spacesRoute(new Request(url("/api/v1/spaces?limit=2")), {});
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(Array.isArray(data.items)).toBe(true);
    expect(data).toHaveProperty("nextCursor");
  });

  it("answers a bad query with a 400 and the standard error", async () => {
    const response = await spacesRoute(new Request(url("/api/v1/spaces?limit=9999")), {});
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION");
  });

  it("answers an unknown space with a 404", async () => {
    const response = await spaceRoute(new Request(url("/api/v1/spaces/nope")), params({ slug: "nope" }));
    expect(response.status).toBe(404);
  });

  it("asks for sign-in before anything private", async () => {
    expect((await listBookingsRoute(new Request(url("/api/v1/bookings")), {})).status).toBe(401);
    expect((await createBookingRoute(new Request(url("/api/v1/bookings"), body({})), {})).status).toBe(401);
    const id = "00000000-0000-4000-8000-000000000000";
    expect((await decisionRoute(new Request(url(`/api/v1/bookings/${id}/decision`), body({ action: "confirm" })), params({ id }))).status).toBe(401);
  });

  it("lists events for anyone and asks for sign-in to take a place", async () => {
    expect((await eventsRoute(new Request(url("/api/v1/events")), {})).status).toBe(200);
    const id = "00000000-0000-4000-8000-000000000000";
    expect((await rsvpRoute(new Request(url(`/api/v1/events/${id}/rsvp`), body({})), params({ id }))).status).toBe(401);
  });

  it("refuses a booking request that comes from another site", async () => {
    const response = await createBookingRoute(new Request(url("/api/v1/bookings"), body({}, { origin: "https://evil.example" })), {});
    expect(response.status).toBe(403);
  });

  it("keeps the cron route closed without the secret", async () => {
    expect((await cron(new Request(url("/api/cron/expire-holds")), {})).status).toBe(403);
    expect((await cron(new Request(url("/api/cron/expire-holds"), { headers: { authorization: "Bearer guess" } }), {})).status).toBe(403);
  });
});
