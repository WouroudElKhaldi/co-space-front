import { expect, test } from "vitest";
import { changesPublicPages, refreshPublicPages } from "@/lib/refresh";

test.each([
  ["PATCH", "/api/v1/admin/settings", true],
  ["POST", "/api/v1/admin/spaces/hawsh/decision", true],
  ["PATCH", "/api/v1/studio/spaces/hawsh", true],
  ["PUT", "/api/v1/studio/spaces/hawsh/floors/1", true],
  ["DELETE", "/api/v1/studio/spaces/hawsh/photos/1", true],
  ["POST", "/api/v1/events/1/rsvp", true],
  ["POST", "/api/v1/spaces/hawsh/events", true],
  ["POST", "/api/v1/bookings/1/review", true],
  ["GET", "/api/v1/events", false],
  ["POST", "/api/v1/bookings", false],
  ["POST", "/api/v1/spaces/hawsh/save", false],
  ["POST", "/api/v1/studio/spaces/hawsh/keys", false],
])("%s %s refreshes the public pages: %s", (method, path, yes) => {
  expect(changesPublicPages(method, path)).toBe(yes);
});

test("outside a running site it does nothing", () => {
  expect(() => refreshPublicPages()).not.toThrow();
});
