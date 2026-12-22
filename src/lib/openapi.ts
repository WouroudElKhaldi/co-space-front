import { z } from "zod";
import { listPeopleQuery } from "@/features/admin/people";
import { decisionBody as spaceDecisionBody, listSpacesAdminQuery } from "@/features/approvals/service";
import { createBookingBody, decisionBody as bookingDecisionBody, listBookingsQuery, seatsQuery } from "@/features/bookings/schema";
import { contactBody, listEnquiriesQuery, updateEnquiryBody } from "@/features/enquiries/schema";
import { calendarQuery, createEventBody, listEventsQuery, updateEventBody } from "@/features/events/schema";
import { saveFloorBody } from "@/features/floorplan/schema";
import { deleteMeBody, updateMeBody } from "@/features/account/service";
import { createSpaceOrDraftBody, updateSpaceBody } from "@/features/listing/schema";
import { listNotificationsQuery, readBody } from "@/features/notifications/service";
import { photoOrderBody } from "@/features/listing/photos";
import { authorizeBody, requestQuery } from "@/features/mcp/oauth";
import { createKeyBody } from "@/features/mcp/keys";
import { createRoleBody, inviteBody, memberBody, registerBody, updateRoleBody } from "@/features/team/schema";
import { createReviewBody, listReviewsQuery, updateReviewBody } from "@/features/reviews/schema";
import { availabilityQuery, detailQuery, listSpacesQuery, photosQuery } from "@/features/spaces/schema";
import { overviewQuery } from "@/features/studio/overview";
import { updateSettingsBody } from "@/features/settings/schema";
import { patchOnboardingBody, tourBody } from "@/features/onboarding/service";
import { closuresQuery, createClosureBody, statsQuery, studioBookingsQuery } from "@/features/studio/schema";

type Who = "anyone" | "signed in" | "team with team.manage" | "team with ai.connect" | "invited person" | "space owner or admin" | "admin";
type Method = "get" | "post" | "put" | "patch" | "delete";
type Op = { method: Method; path: string; summary: string; who: Who; query?: z.ZodType; body?: z.ZodType; status?: number };

// Every route under src/app/api/v1, with who may call it and the shape of what it takes.
// tests/openapi.test.ts fails when a route file has no entry here, or when docs/openapi.json is out of date.
export const operations: Op[] = [
  { method: "get", path: "/spaces", summary: "List approved spaces (cards with photos and busy hours)", who: "anyone", query: listSpacesQuery },
  { method: "get", path: "/admin/stats", summary: "Daily numbers, totals and busiest spaces for the admin desk", who: "admin" },
  { method: "get", path: "/me/onboarding", summary: "Welcome answers and tour progress (owner-like people see show: true until done)", who: "signed in" },
  { method: "patch", path: "/me/onboarding", summary: "Save welcome answers or finish the welcome", who: "signed in", body: patchOnboardingBody },
  { method: "post", path: "/me/onboarding/tour", summary: "Start, step, skip, finish or restart the dashboard tour", who: "signed in", body: tourBody },
  { method: "get", path: "/studio/overview", summary: "The owner's start page: today, this week, waiting requests, next arrivals, latest reviews (own spaces only)", who: "signed in", query: overviewQuery },
  { method: "get", path: "/settings", summary: "Site settings (the colour theme)", who: "anyone" },
  { method: "patch", path: "/admin/settings", summary: "Choose the site's colour theme", who: "admin", body: updateSettingsBody },
  { method: "post", path: "/spaces", summary: "List a new space (waits for an admin)", who: "signed in", body: createSpaceOrDraftBody, status: 201 },
  { method: "get", path: "/spaces/{slug}", summary: "One space with floors, rooms, rates and offers", who: "anyone", query: detailQuery },
  { method: "get", path: "/spaces/{slug}/photos", summary: "All photos of a space, gallery first", who: "anyone", query: photosQuery },
  { method: "get", path: "/spaces/{slug}/reviews", summary: "Reviews of a space with a summary", who: "anyone", query: listReviewsQuery },
  { method: "get", path: "/spaces/{slug}/rooms/{roomId}/availability", summary: "Start times of one day for a room", who: "anyone", query: availabilityQuery },
  { method: "get", path: "/spaces/{slug}/rooms/{roomId}/seats", summary: "Free and taken seats for a time range", who: "anyone", query: seatsQuery },
  { method: "put", path: "/spaces/{slug}/save", summary: "Save a space", who: "signed in" },
  { method: "delete", path: "/spaces/{slug}/save", summary: "Remove a saved space", who: "signed in" },
  { method: "post", path: "/spaces/{slug}/events", summary: "Create an event", who: "space owner or admin", body: createEventBody, status: 201 },

  { method: "get", path: "/bookings", summary: "My bookings", who: "signed in", query: listBookingsQuery },
  { method: "post", path: "/bookings", summary: "Book (send an Idempotency-Key header)", who: "signed in", body: createBookingBody, status: 201 },
  { method: "get", path: "/bookings/quote", summary: "Price and whether it can be booked (resourceIds comma separated)", who: "anyone", query: createBookingBody },
  { method: "get", path: "/bookings/{id}", summary: "One booking", who: "signed in" },
  { method: "get", path: "/bookings/token/{token}", summary: "Find a booking by its public token", who: "signed in" },
  { method: "post", path: "/bookings/{id}/cancel", summary: "Cancel a booking", who: "signed in" },
  { method: "post", path: "/bookings/{id}/decision", summary: "Confirm or decline a request", who: "space owner or admin", body: bookingDecisionBody },
  { method: "post", path: "/bookings/{id}/review", summary: "Review a finished booking", who: "signed in", body: createReviewBody, status: 201 },

  { method: "patch", path: "/reviews/{id}", summary: "Change my review", who: "signed in", body: updateReviewBody },
  { method: "delete", path: "/reviews/{id}", summary: "Remove a review (author or admin)", who: "signed in" },

  { method: "get", path: "/events", summary: "Events by day range, kind and city", who: "anyone", query: listEventsQuery },
  { method: "get", path: "/events/calendar", summary: "Events per day for a month", who: "anyone", query: calendarQuery },
  { method: "get", path: "/events/{id}", summary: "One event", who: "anyone" },
  { method: "patch", path: "/events/{id}", summary: "Change an event", who: "space owner or admin", body: updateEventBody },
  { method: "post", path: "/events/{id}/cancel", summary: "Cancel an event", who: "space owner or admin" },
  { method: "post", path: "/events/{id}/rsvp", summary: "Take a place", who: "signed in" },
  { method: "delete", path: "/events/{id}/rsvp", summary: "Give the place back", who: "signed in" },
  { method: "get", path: "/events/{id}/attendees", summary: "Who is going", who: "space owner or admin" },

  { method: "post", path: "/contact", summary: "Send a message (5 an hour per address)", who: "anyone", body: contactBody, status: 201 },
  { method: "patch", path: "/enquiries/{id}", summary: "Mark an enquiry new, answered or closed", who: "space owner or admin", body: updateEnquiryBody },

  { method: "get", path: "/me", summary: "My account", who: "signed in" },
  { method: "patch", path: "/me", summary: "Change my name or language, or switch between booking and hosting", who: "signed in", body: updateMeBody },
  { method: "delete", path: "/me", summary: "Delete my account (needs the password)", who: "signed in", body: deleteMeBody },
  { method: "get", path: "/me/spaces", summary: "Spaces I listed, any status", who: "signed in" },
  { method: "get", path: "/me/saved", summary: "My saved spaces as cards", who: "signed in", query: listSpacesQuery },
  { method: "get", path: "/me/saved/slugs", summary: "Slugs of my saved spaces", who: "signed in" },
  { method: "get", path: "/me/reviewable", summary: "Finished bookings I have not reviewed", who: "signed in" },
  { method: "get", path: "/me/notifications", summary: "My notifications", who: "signed in", query: listNotificationsQuery },
  { method: "post", path: "/me/notifications/read", summary: "Mark some or all notifications read", who: "signed in", body: readBody },
  { method: "patch", path: "/me/notifications/{id}", summary: "Mark one notification read", who: "signed in" },

  { method: "patch", path: "/studio/spaces/{slug}", summary: "Change a space and its booking rules", who: "space owner or admin", body: updateSpaceBody },
  { method: "get", path: "/studio/spaces/{slug}", summary: "One of my spaces for the editor, with the listing steps and whether it is ready", who: "space owner or admin" },
  { method: "delete", path: "/studio/spaces/{slug}", summary: "Delete a draft", who: "space owner or admin" },
  { method: "post", path: "/studio/spaces/{slug}/submit", summary: "Send a draft (when ready) or a turned-down space to the queue", who: "space owner or admin" },
  { method: "post", path: "/studio/spaces/{slug}/photos", summary: "Upload a photo (multipart field file; jpg, png or webp)", who: "space owner or admin", status: 201 },
  { method: "delete", path: "/studio/spaces/{slug}/photos/{photoId}", summary: "Delete a photo", who: "space owner or admin" },
  { method: "put", path: "/studio/spaces/{slug}/photos/order", summary: "Set the photo order (the first is the cover)", who: "space owner or admin", body: photoOrderBody },
  { method: "get", path: "/studio/spaces/{slug}/team", summary: "Members, invitations and roles of a space (invitations only with team.manage)", who: "signed in" },
  { method: "post", path: "/studio/spaces/{slug}/team/invitations", summary: "Invite someone by email with a role", who: "team with team.manage", body: inviteBody, status: 201 },
  { method: "delete", path: "/studio/spaces/{slug}/team/invitations/{id}", summary: "Cancel an invitation", who: "team with team.manage" },
  { method: "patch", path: "/studio/spaces/{slug}/team/members/{id}", summary: "Change a member's role", who: "team with team.manage", body: memberBody },
  { method: "delete", path: "/studio/spaces/{slug}/team/members/{id}", summary: "Remove a member", who: "team with team.manage" },
  { method: "post", path: "/studio/spaces/{slug}/team/roles", summary: "Add a role", who: "team with team.manage", body: createRoleBody, status: 201 },
  { method: "patch", path: "/studio/spaces/{slug}/team/roles/{id}", summary: "Change a role", who: "team with team.manage", body: updateRoleBody },
  { method: "delete", path: "/studio/spaces/{slug}/team/roles/{id}", summary: "Delete a role nobody uses", who: "team with team.manage" },
  { method: "get", path: "/invitations/{token}", summary: "What an invitation link is for", who: "anyone" },
  { method: "post", path: "/invitations/{token}/accept", summary: "Join the team with the account the invitation was sent to", who: "invited person" },
  { method: "post", path: "/invitations/{token}/register", summary: "Make an account from the invitation and join", who: "anyone", body: registerBody, status: 201 },
  { method: "get", path: "/studio/spaces/{slug}/keys", summary: "My AI keys for this space and the apps connected", who: "team with ai.connect" },
  { method: "post", path: "/studio/spaces/{slug}/keys", summary: "Make an AI key (the secret is shown once)", who: "team with ai.connect", body: createKeyBody, status: 201 },
  { method: "delete", path: "/studio/spaces/{slug}/keys/{id}", summary: "Delete one of my AI keys", who: "team with ai.connect" },
  { method: "get", path: "/admin/keys", summary: "My admin AI keys", who: "admin" },
  { method: "post", path: "/admin/keys", summary: "Make an admin AI key (the secret is shown once)", who: "admin", body: createKeyBody, status: 201 },
  { method: "delete", path: "/admin/keys/{id}", summary: "Delete one of my admin AI keys", who: "admin" },
  { method: "delete", path: "/studio/spaces/{slug}/connected-apps/{id}", summary: "Disconnect an AI app", who: "team with ai.connect" },
  { method: "delete", path: "/admin/connected-apps/{id}", summary: "Disconnect an admin AI app", who: "admin" },
  { method: "get", path: "/oauth/request", summary: "Which app asks to connect and which workspaces I can give it", who: "signed in", query: requestQuery },
  { method: "post", path: "/oauth/authorize", summary: "Say yes (or no) to an app: returns where to send the browser", who: "signed in", body: authorizeBody },
  { method: "get", path: "/photos/{id}", summary: "An uploaded photo", who: "anyone" },
  { method: "get", path: "/studio/spaces/{slug}/bookings", summary: "Bookings of a day or range", who: "space owner or admin", query: studioBookingsQuery },
  { method: "get", path: "/studio/spaces/{slug}/closures", summary: "Closures", who: "space owner or admin", query: closuresQuery },
  { method: "post", path: "/studio/spaces/{slug}/closures", summary: "Close a room or the space for a time", who: "space owner or admin", body: createClosureBody, status: 201 },
  { method: "delete", path: "/studio/spaces/{slug}/closures/{groupId}", summary: "Open a closure again", who: "space owner or admin" },
  { method: "get", path: "/studio/spaces/{slug}/stats", summary: "Occupancy per day", who: "space owner or admin", query: statsQuery },
  { method: "get", path: "/studio/spaces/{slug}/enquiries", summary: "Enquiries about a space", who: "space owner or admin", query: listEnquiriesQuery },
  { method: "get", path: "/studio/spaces/{slug}/floors", summary: "Floors with rooms and seats", who: "space owner or admin" },
  { method: "post", path: "/studio/spaces/{slug}/floors", summary: "Add a floor", who: "space owner or admin", body: saveFloorBody, status: 201 },
  { method: "put", path: "/studio/spaces/{slug}/floors/{floorId}", summary: "Save a floor plan (version checked)", who: "space owner or admin", body: saveFloorBody },
  { method: "delete", path: "/studio/spaces/{slug}/floors/{floorId}", summary: "Delete a floor", who: "space owner or admin" },

  { method: "get", path: "/admin/spaces", summary: "Spaces by status, oldest first", who: "admin", query: listSpacesAdminQuery },
  { method: "get", path: "/admin/spaces/{slug}", summary: "Whose space this is", who: "admin" },
  { method: "get", path: "/admin/people", summary: "People who book, or people who own spaces, newest first", who: "admin", query: listPeopleQuery },
  { method: "get", path: "/admin/people/{id}/overview", summary: "The start page of someone's studio", who: "admin", query: overviewQuery },
  { method: "get", path: "/admin/people/{id}/spaces", summary: "Someone's spaces, without drafts", who: "admin" },
  { method: "post", path: "/admin/spaces/{slug}/decision", summary: "Approve, turn down or archive a space", who: "admin", body: spaceDecisionBody },
  { method: "get", path: "/admin/enquiries", summary: "General messages", who: "admin", query: listEnquiriesQuery },
];

const jsonSchema = (schema: z.ZodType) => z.toJSONSchema(schema, { io: "input", unrepresentable: "any", target: "draft-2020-12" });

function queryParameters(schema: z.ZodType) {
  const { properties = {}, required = [] } = jsonSchema(schema) as { properties?: Record<string, object>; required?: string[] };
  return Object.entries(properties).map(([name, s]) => ({ name, in: "query", required: required.includes(name), schema: s }));
}

const errorResponse = { description: "An error: { error: { code, message, details } }", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };

export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of operations) {
    const pathParams = [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    const parameters = [...pathParams, ...(op.query ? queryParameters(op.query) : [])];
    paths[op.path] ??= {};
    paths[op.path]![op.method] = {
      summary: op.summary,
      description: `Who: ${op.who}.`,
      tags: [op.path.split("/")[1]],
      ...(parameters.length ? { parameters } : {}),
      ...(op.body ? { requestBody: { required: true, content: { "application/json": { schema: jsonSchema(op.body) } } } } : {}),
      ...(op.who === "anyone" ? {} : { security: [{ session: [] }] }),
      responses: {
        [String(op.status ?? 200)]: { description: "The result, as described in docs/api.md", content: { "application/json": { schema: { type: "object" } } } },
        "400": errorResponse,
        ...(op.who === "anyone" ? {} : { "401": errorResponse }),
        "404": errorResponse,
        "429": errorResponse,
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "CoSpace API", version: "1", description: "Details of every response are in docs/api.md. Writes need the same origin as the site." },
    servers: [{ url: "/api/v1" }],
    paths,
    components: {
      securitySchemes: { session: { type: "apiKey", in: "cookie", name: "better-auth.session_token", description: "The sign-in cookie set by /api/auth." } },
      schemas: {
        Error: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: { code: { enum: ["VALIDATION", "UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "CONFLICT", "RATE_LIMITED", "INTERNAL"] }, message: { type: "string" }, details: {} },
              required: ["code", "message"],
            },
          },
          required: ["error"],
        },
      },
    },
  };
}
