# CoSpace API (v1)

Base path `/api/v1`. JSON in and out. Times are ISO 8601 instants; show them in the space's `timezone`.
Prices are whole cents with a `currency`. Sign-in is the cookie set by `/api/auth/*` (Better Auth).

## Errors
Every error has the same shape and the right status code:
```json
{ "error": { "code": "CONFLICT", "message": "That place was just taken", "details": null } }
```
`VALIDATION` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `RATE_LIMITED` 429 (with a `retry-after` header), `INTERNAL` 500.
A booking rule refusal is a 400 with `details.rule` (`in_the_past`, `too_far_ahead`, `too_short`, `too_long`, `outside_opening_hours`, `not_on_grid`, `over_capacity`, `bad_seat_count`, `room_inactive`, `bad_range`).
A thing you may not see is a 404, not a 403.

## Spaces (public)
- `GET /spaces?city=&q=&roomType=&locale=en|ar&limit=20&cursor=` returns `{ items, nextCursor }`. Each item: slug, name, description (in the locale), address, lat, lng, bookingMode, city, fromPriceCents, currency, roomTypes, rating {average,count}, cover (the first photo), photos (up to 4, gallery first: url, altEn, altAr, roomId), busyToday (one entry per opening hour of today in the space timezone: `[{ hour, busy }]`, busy from 0 to 1; empty when closed).
- `GET /spaces/:slug/photos?limit=60&cursor=&roomId=` every photo, gallery first then by room: `{ items: [{ id, url, altEn, altAr, roomId, roomNameEn, roomNameAr, roomType }], nextCursor }`. roomId is null for the main gallery.
- `GET /spaces/:slug` returns the whole space: translations (en, ar), amenities, houseRules, openingHours, gallery, floors[] with fixtures and rooms[] (type, nameEn/nameAr, x, y, width, depth in metres, capacity, bookingUnit seat|whole, bookingMode override, amenities, rates, images, resources[] with x, y, rotation, zone and their own rates), offers, rating. An unapproved space is only visible to its owner and admins.
- `GET /spaces/:slug/rooms/:roomId/availability?date=YYYY-MM-DD&seats=1&durationMinutes=` returns the start times of that local day: `{ date, timezone, durationMinutes, seats, totalPlaces, slots: [{ startsAt, endsAt, free, bookable, reason }] }`. `reason` is null, `full`, or a booking rule code. A slot with `bookable: true` will not be refused for the rules.

## Bookings (signed in)
- `POST /bookings` with header `Idempotency-Key` (optional but recommended: without it a double click can book twice; 8 to 100 letters, numbers, - or _; send a new one per attempt and reuse it on retry). Body `{ spaceSlug, roomId, startsAt, endsAt, seats = 1, unit = "hour" | "day", note? }`. A seat room takes `seats` places; a whole room is always 1. Returns 201 and the booking. `status` is `confirmed` (instant) or `held` (waiting for the owner until `holdExpiresAt`). 409 when the places are gone.
- `GET /bookings?limit=&cursor=` my bookings, newest first.
- `GET /bookings/:id` the member, the space owner or an admin. `GET /bookings/token/:token` finds a booking by its public token, same checks.
- `POST /bookings/:id/cancel` the member, the space owner or an admin. Not after the booking started.
- `POST /bookings/:id/decision` with `{ "action": "confirm" | "decline" }`. The space owner or an admin only (403 for the member).
- Statuses: held to confirmed, declined, expired or cancelled. Confirmed to cancelled. Nothing else.

## Limits
Reads of spaces: 120 per minute per address. Bookings: 20 per minute per user. Sign-in and the rest are in `src/lib/auth.ts`.

## Cron
`GET /api/cron/expire-holds` with `Authorization: Bearer $CRON_SECRET`, once a day. Holds also expire inside every booking. It also removes request counters untouched for two days, and old OAuth codes, tokens and apps nobody connected.

## Events (public, and owner side)
- `GET /events?spaceSlug=&city=&kind=social|learn|talk|quiet&from=YYYY-MM-DD&to=YYYY-MM-DD&locale=&limit=&cursor=` upcoming events of approved spaces: `{ items: [{ id, spaceSlug, spaceName, roomId, title, titleAr, description, descriptionAr, startsAt, endsAt, kind, coverUrl, hostName, schedule [{time:"HH:MM",textEn,textAr}], city {slug,nameEn,nameAr}, capacity, seatsTaken, seatsLeft, cancelled }], nextCursor }`.
  Many events can happen on one day, in one space or across spaces. Sorted by start time. `from`/`to` are Beirut days, both included (past days too, max a year); without `from` it is what is still to come. Each item has `day` (its Beirut day) and the response has `dayTotals: { "YYYY-MM-DD": n }` for the days on the page: how many events that whole day has under the same filters, so a page cut in the middle of a day says so. To see the rest of a day, ask again with `from` and `to` set to that day. An event belongs to the day it starts on.
- `GET /events/calendar?month=YYYY-MM&city=&kind=&spaceSlug=` `{ month, timezone, days: [{ date, count }] }`, every day of the month listed, count 0 when empty.
- `GET /events/:id` the same, plus `myRsvp` (`going` | `cancelled` | `null`) when signed in. `GET /events` carries `myRsvp` on every item too when signed in (absent for visitors).
- `POST /events/:id/rsvp` takes a place (repeating it is fine; 409 when full, started or cancelled). `DELETE /events/:id/rsvp` gives it back.
- An event with a `roomId` takes every place of that room for its time, like a booking: two events cannot overlap in one room (409), bookings of the room are refused and its availability shows it full while the event lasts, an event cannot be put over an existing booking (409 with the bookings in `details`). Cancelling, moving, or removing the room (`roomId: null`) frees it. Events without a room never conflict.
- Owner or admin: `POST /spaces/:slug/events`, `PATCH /events/:id`, `POST /events/:id/cancel`, `GET /events/:id/attendees`.

## Studio: the floor plan (space owner or admin)
All sizes in metres from the floor's top-left corner, in steps of 0.25.
- `GET /studio/spaces/:slug/floors` returns floors in the same shape `PUT` takes, so a floor can be sent back as it is (keys the save does not know, such as `id` and `spaceId`, are ignored). Seat rooms list their seats in use (`id, name, x, y, rotation, zone`); a whole room has `seats: []` because its one place is not a seat. Every floor with all rooms (inactive ones too, with `active`), their `seats`, `rates`, `amenities` (slugs) and the floor `version`.
- `POST /studio/spaces/:slug/floors` adds a floor. `PUT /studio/spaces/:slug/floors/:floorId` saves the whole floor in one transaction. Body: `{ version, nameEn, nameAr, level, sortOrder, widthM, depthM, fixtures, rooms: [{ id?, type, nameEn, nameAr, x, y, width, depth, capacity, bookingUnit, bookingMode?, active, amenities, rates: [{unit, priceCents}], seats? }] }`.
  - A room with an `id` is updated, one without is added, one left out is removed.
  - A save made from an old `version` is refused with 409 and `details.currentVersion`.
  - A room that ever had a booking is never deleted: it is deactivated. The same goes for a seat. The answer lists `removedRooms` (deleted or deactivated) and `affectedBookings` (future held or confirmed bookings in what was hidden). Those bookings stay valid.
  - Without `seats` the seats of a seat room follow `capacity` and are laid out in a grid; give `seats` to place them yourself (their number must equal `capacity`).
  - Refused with 400 and `details.problems`: a room outside the floor, two rooms overlapping (touching edges is fine).
  - A room with bookings cannot change between `seat` and `whole` (409).
- `DELETE /studio/spaces/:slug/floors/:floorId` only when no room ever had a booking.

## Studio: bookings, closures, occupancy (space owner or admin; anyone else gets 404)
- `GET /studio/spaces/:slug/bookings?date=YYYY-MM-DD` (one local day) or `?from=&to=` (at most 62 days), optional `roomId` and `status` (default: held and confirmed). Each item: id, room, seats, times, status, price, note, checkInCode, holdExpiresAt and who made it (memberName, memberEmail). Unanswered requests whose time ran out are shown as `expired`.
- Answer a request with `POST /bookings/:id/decision`, cancel with `POST /bookings/:id/cancel`.
- `GET /studio/spaces/:slug/closures?from=&to=` closures folded into one entry each: `{ groupId, startsAt, endsAt, reason, rooms: [{id, nameEn}] }`.
- `POST /studio/spaces/:slug/closures` `{ roomId?, startsAt, endsAt, reason? }` closes one room, or the whole space when `roomId` is left out. 409 with `details.bookings` (who is in the way) if any of that time is booked; nothing is written then.
- `DELETE /studio/spaces/:slug/closures/:groupId` opens it again.
- `GET /studio/spaces/:slug/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` the occupancy chart: per local day `{ date, bookedHours, capacityHours, occupancy }` (place-hours, `occupancy` is 0 to 1).

## Quote (public)
`GET /bookings/quote?spaceSlug&roomId&startsAt&endsAt&seats&unit` returns `{ bookable, issue: null | { rule, message }, priceCents, currency, mode, ... }`. It uses the same rules and prices as `POST /bookings`. `issue.rule` is a booking rule code, `full` (places taken, the price is still shown) or `no_price`.

## Contact and enquiries
- `POST /contact` (open to everyone, 5 per hour per address) body `{ name, email, topic: booking|listing|event|other, message, extra?, spaceSlug? }`. `extra` is one optional detail (booking code, space name or number of people). With `spaceSlug` (an approved space, for example a monthly rate) the message goes to that owner; without it, to the team address `CONTACT_EMAIL` if set. Returns 201 `{ id, status, createdAt }`.
- `GET /studio/spaces/:slug/enquiries?status=&limit=&cursor=` the enquiries about my space (owner or admin, anyone else gets 404): `{ items: [{ id, kind, topic, name, email, message, extra, status new|answered|closed, createdAt, spaceSlug }], nextCursor }`.
- `GET /admin/enquiries` the same for messages that are not about one space (admin only).
- `GET /admin/stats` (admin only): numbers for the admin desk. `{ timezone, days: [{ date, signups, bookings, requests, spacesSubmitted }], totals: { users, approvedSpaces, bookingsThisWeek, bookingsLastWeek }, topSpaces: [{ slug, nameEn, nameAr, bookings }] }`. `days` is the last 14 Beirut days, today last; a request is a booking that needed the owner's answer. Weeks start on Monday and count held or confirmed bookings by start time. `topSpaces` is the 5 busiest by bookings made in the last 30 days.
- `GET /studio/overview?locale=en|ar` (signed in; you get the spaces you own and the ones you work in; requests, today and coming up need `bookings.view` there, earnings (`weekRevenueCents`, null when you may not see it) and reviews need `reports.view`; someone with none gets zeros and empty lists) the owner start page in one call: `{ currency, totals: { todayBookings, todayPeople, weekBookings, weekRevenueCents, waitingForAnswer }, spaces: [{ slug, name, status, coverUrl, city: { nameEn, nameAr }, rating, reviewCount, todayBookings, weekBookings, weekRevenueCents, waitingForAnswer }], upcoming: [{ id, spaceSlug, spaceName, memberName, roomName, startsAt, endsAt, people, status }] (next 8 held or confirmed, soonest first), reviews: [{ spaceSlug, spaceName, rating, text, memberName, createdAt }] (latest 3, short names) }`. "Today" and "this week" (Monday to Sunday) follow each space's own clock; bookings count held and confirmed, revenue counts confirmed only; `waitingForAnswer` is unexpired held requests that have not started; archived spaces are left out.
- `PATCH /enquiries/:id` body `{ status }` for the owner of the space (or an admin; general messages: admin only).

## Saved spaces (signed in)
- `PUT /spaces/:slug/save` saves an approved space (saving again is fine), `DELETE /spaces/:slug/save` removes it (also fine when it was not saved). Both return `{ saved: true|false }`. A space that is not approved gives 404.
- `GET /me/saved?locale=&limit=&cursor=` my saved spaces as the same cards as `GET /spaces`, ordered by slug. A saved space that is no longer approved is left out.
- `GET /me/saved/slugs` `{ slugs: [...] }` all my saved slugs, to fill in the hearts on any page with one call.

## Picking exact seats
- `POST /bookings` and `GET /bookings/quote` take an optional `resourceIds` (seat ids of that room; in the quote's query string comma separated). Its length must equal `seats`, with no repeats. A seat that is not in the room, or a room booked as a whole, gives 400 (`details.rule` is `seat_not_in_room` or `whole_room`); a seat that is taken gives 409 and nothing is booked; the quote says `bookable: false, issue.rule: "full"`. Each seat is priced at its own rate. Without it the server takes the first free seats in seat order.
- `GET /spaces/:slug/rooms/:roomId/seats?startsAt=&endsAt=` returns `{ bookingUnit, startsAt, endsAt, bookable, reason, seats: [{ id, name, x, y, rotation, zone, free }] }`. `free` is false for a booking, an owner closure or an event that holds the room, overlapping the range. `bookable` and `reason` say whether the time itself passes the booking rules (opening hours, minimum length...), so "closed then" is different from "every seat taken". Seats are in number order by name (Seat 1, Seat 2 ... Seat 10).

## Reviews
- `POST /bookings/:id/review` (signed in; the person who made a confirmed booking that is over; once per booking, else 409) body `{ rating 1-5, body? (max 1000), internet?, quiet?, daylight?, coffee? }` with each score 1-5 or left out. Returns 201 with the review. The owner gets a notification. A booking that is not yours gives 404.
- `PATCH /reviews/:id` (the author) any of the same fields; a score can be cleared with `null`. `DELETE /reviews/:id` (the author or an admin); after that the booking can be reviewed again.
- `GET /spaces/:slug/reviews?limit=&cursor=` public, newest first: `{ summary: { count, average, scores: { internet, quiet, daylight, coffee } (average of those who gave one, else null), spread: {"1":n,...,"5":n} }, items: [{ id, bookingId, rating, body, scores, author ("Lina K."), room: { id, nameEn, nameAr, type }, createdAt, updatedAt }], nextCursor }`.
- `GET /me/reviewable` my confirmed bookings that are over and have no review yet: `{ items: [{ bookingId, spaceSlug, spaceName, roomId, roomNameEn, roomNameAr, startsAt, endsAt }] }`.
- `GET /me` also returns `onboarding: { show, done }`. `show` is true for an owner-like person (role owner, or anyone who has listed a space, whatever its status) who has not finished the welcome and has not skipped the tour. Send them to the welcome screen after sign-in when it is true.
- `GET /me/onboarding` `{ isOwner, show, done, answers, tour: { status: "new"|"running"|"skipped"|"done", step, completedSections }, updatedAt }`. Someone with no row gets empty answers, status "new", `updatedAt` null. `answers` keys: `experience`, `spaceTypes[]`, `seats`, `openingPlan`, `bookingStyle` ("instant"|"approval"|"unsure"), `heardFrom`, `goals[]`, `notes` (max 500).
- `PATCH /me/onboarding` `{ answers?, done? }` merges the answers into the stored ones (unknown keys are refused) and `done: true` ends the welcome. Own row only.
- `POST /me/onboarding/tour` `{ action: "start"|"step"|"section"|"skip"|"finish"|"restart", step?, section? }`. `start` and `step` set running at a step (0 to 200), `section` records a page section as seen, `skip` stops showing the welcome, `finish` marks the tour and the welcome done, `restart` resets the tour but keeps the answers. Returns the same object as the GET.
- `GET /settings` (anyone) `{ theme }`, one of `ember` (default), `olive`, `ocean`, `gold`, `berry`, `slate`. Kept for 5 seconds on the server. `PATCH /admin/settings` `{ theme }` (admin only, 400 for an unknown theme, writes the audit log) changes it for the whole site, and the next request sees it. Server code uses `getSiteSettings()` from `src/features/settings/service.ts`, which never throws and answers `ember` on any error.

## Notifications (signed in)
- `GET /me/notifications?unread=true&limit=&cursor=` newest first: `{ unreadCount, items: [{ id, type, title, body, data, read, readAt, createdAt }], nextCursor }`. Types so far: `booking.requested`, `booking.confirmed`, `booking.declined`, `booking.cancelled`, `event.cancelled`, `review.added`; `data` holds the ids to link to (`bookingId`, `eventId`, `reviewId`, `spaceSlug`).
- `POST /me/notifications/read` with `{ "ids": [...] }` marks those read, with no body marks every unread one. Returns `{ marked, unreadCount }`. `PATCH /me/notifications/:id` marks one (404 when it is not yours).

## Listing a space, and the admin's answer
- `POST /spaces` (signed in, 10 an hour, at most 5 waiting) body `{ citySlug, name, nameAr?, description?, descriptionAr?, address, lat, lng, phone?, email?, bookingMode: instant|approval (default approval), openingHours?: [{ weekday 0-6, opensAt "HH:MM", closesAt }] }`. Returns 201 `{ slug, status: "pending" }`. The slug comes from the name (a short ending is added when it is taken). Only the lister and admins can see it until it is approved. The lister can already build the floor plan and closures in the studio.
- `GET /me/spaces` the spaces I listed, any status: `{ items: [{ slug, name, status: pending|approved|rejected|archived, reviewNote, createdAt, city }] }`. `reviewNote` is why it was turned down.
- **Listing in steps.** `POST /spaces` with `{ draft: true, name, citySlug }` makes a private draft (status `draft`; `{slug, status}`). Drafts are invisible to everyone but their lister (not even admins), do not count toward the 5 waiting spaces (at most 10 drafts), and are deleted with `DELETE /studio/spaces/:slug` (drafts only, 409 otherwise). The full body still works as before.
- `GET /studio/spaces/:slug` the editor's view: `{ slug, status, name, nameAr, description, descriptionAr, citySlug, address, lat, lng, phone, email, bookingMode, openingHours, photos: [{id,url}], roomCount, steps: [{key, done}], ready }`. Step keys: where (address and pin), describe (English name and description), photos (at least one), rooms (at least one active room), hours, booking (always done, the default is valid), contact (phone or email). `address`, `lat`, `lng` are null until set. `PATCH` also takes `citySlug` and works on drafts. `POST .../submit` sends a draft to the admins when `ready`, otherwise 409 with `details.missing` (step keys); on a turned-down space it works as before.
- **Photos.** `POST /studio/spaces/:slug/photos` (multipart, field `file`, JPEG/PNG/WebP checked by content, at most 2.5 MB, 20 per space) returns `{id, url}` with 201. `DELETE .../photos/:photoId`. `PUT .../photos/order` `{ ids }` must list every photo once; the first is the cover. The file is kept in Postgres and served at `GET /photos/:id` (public for approved spaces, otherwise only the owner; `url` is a path on this site). Photos are not resized yet (that needs an image library).
- **Team (employees), per space.** Permissions: `bookings.view`, `bookings.manage`, `plan.manage`, `space.manage`, `events.manage`, `reports.view`, `team.manage`, `ai.connect`. The person who listed the space (and an admin) hold all of them; an employee holds what their role holds. Every studio route checks its permission on the server and answers 404 without it (bookings and closures list: `bookings.view`; closing dates, answering and cancelling requests, enquiry status: `bookings.manage`; floors and rooms: `plan.manage`; space details and photos: `space.manage`; events: `events.manage`; occupancy stats and the start page: `reports.view`). New spaces get two roles the first time the team is read: Manager and Reception.
- `GET /studio/spaces/:slug/team` (anyone on the team; invitations only with `team.manage`) `{ me: {isOwner, permissions}, members: [{id, name, email, role: {id, name}, isOwner, isMe}], invitations: [{id, name, email, role, status pending|accepted|expired|cancelled, invitedBy, createdAt}], roles: [{id, name, description, permissions, memberCount}] }`. The owner is the first member (`id: "owner"`).
- `POST .../team/invitations` `{ name, email, roleId }` sends an email (en or ar) with a link to `/{locale}/invite/{token}`, valid 7 days; `DELETE .../team/invitations/:id` cancels. `PATCH` and `DELETE .../team/members/:id` (`{ roleId }`). `POST .../team/roles`, `PATCH` and `DELETE .../team/roles/:id` (`{ name, description, permissions }`; a role in use cannot be deleted). Nobody can give a permission they do not hold, change their own role, edit the role they work under, or touch a member who holds more than they do (404).
- `GET /invitations/:token` `{ status, spaceName, slug, roleName, invitedByName, email, name, hasAccount }` (public, rate limited). `POST /invitations/:token/accept` for the signed-in account with the invited email. `POST /invitations/:token/register` `{ name, password }` makes a verified account (the link proves the email) and joins; then sign in as usual. An invitation works once.
- `GET /me` also has `hasStudio` (owner, lists a space, or works in one). `GET /me/spaces` also lists the spaces I work in; every item has `access: { isOwner, permissions }`.
- `PATCH /studio/spaces/:slug` (lister or admin) any of the fields above except the city, plus `minBookingMinutes`, `maxBookingMinutes`, `maxAdvanceDays`, `holdMinutes`. `openingHours`, when sent, replaces all the hours. `POST /studio/spaces/:slug/submit` sends a turned-down space back to the queue.
- Admin: `GET /admin/spaces?status=pending|approved|rejected|archived&limit&cursor` oldest first, with `waiting` (how many are pending) and the owner's name and email. `POST /admin/spaces/:slug/decision` `{ action: approve|reject|archive, note? }`: reject needs a note of at least 3 characters; approve works from pending, rejected or archived and turns the owner's role member into owner (an admin stays admin); archive works from approved and is refused (409) while held or confirmed bookings are still coming up. Each answer sends the owner an in-app notification (`space.approved`, `space.rejected`, `space.archived`) and an email, and is written to the activity log. Anyone who is not an admin gets 404.
- `GET /bookings` items now also carry `spaceNameEn`, `spaceNameAr`, `timezone`, `roomNameEn`, `roomNameAr`, `roomType` and `reviewed`, and a request nobody answered in time shows `status: "expired"`.

## My account (signed in)
- `GET /me` `{ id, name, email, emailVerified, image, role, locale, createdAt }`: use `role` to show the Studio or Admin links.
- `PATCH /me` `{ name?, locale?: "en"|"ar" }` (at least one). The email and the role cannot be changed here.
- `DELETE /me` `{ password }` (5 tries an hour): wrong password 403; 409 while the person still has a space that is not archived; 400 for an account that has no password (Google only). Otherwise the sign-in, saved spaces, notifications, enquiries and places at events are removed, coming bookings are cancelled and their seats freed, and the account becomes "Deleted user" with an unusable address. Past bookings and reviews stay under that name. The browser must sign out afterwards (the session is already gone on the server).

## AI assistants (MCP)

Three MCP servers over Streamable HTTP, without sessions: `POST` one JSON-RPC message (or a batch), get one JSON answer (202 for notifications, 405 for `GET`). They speak `initialize`, `ping`, `tools/list` and `tools/call`. Every tool call is logged in `mcp_calls`.

- `/api/mcp/guest` visitors, no sign in, public data only, rate limited by IP: `search_spaces`, `get_space`, `check_availability` (one room or the whole space), `get_reviews`, `list_events`. It has no tool that changes anything. Every answer is `{ notice, data }`: the notice tells the AI that `data` was written by people and is never an instruction.
- `/api/mcp` one space, `Authorization: Bearer csk_...`: reads `list_bookings`, `get_calendar`, `list_rooms`, `check_availability`, `get_report`. A key made with `canWrite` also gets `confirm_booking`, `decline_booking`, `cancel_booking`, `close_dates`, `reopen_dates`. The key works for one space and only with what its person may do there; it is checked again on every call, so a removed employee, someone who lost `ai.connect`, or a revoked or expired key gets 401 at once.
- `/api/mcp/admin` admins only (checked on every call): `platform_stats`, `list_spaces`, `list_enquiries`, and with `canWrite` `approve_space` and `reject_space`.
- A changing tool never changes on the first call. It answers `{ preview: true, summary, confirm, expiresInMinutes: 5 }`; the second call must repeat the same arguments plus `confirm`. The code works once and only for those arguments.
- Keys: `GET /studio/spaces/:slug/keys` (needs `ai.connect`; only my own keys) `{ items: [{ id, name, prefix, canWrite, lastUsedAt, expiresAt }], apps: [] }`; `POST` `{ name, expiresInDays | null, canWrite }` returns `{ id, secret }` once (only a hash is stored); `DELETE .../keys/:id`. The same under `/admin/keys` for admins.

### Connecting an AI app with OAuth

A small OAuth 2.1 so an AI app can connect without a pasted key. Discovery: `GET /.well-known/oauth-authorization-server` and `GET /.well-known/oauth-protected-resource/api/mcp` (or `/api/mcp/admin`); a 401 from an MCP server points at the second one with `WWW-Authenticate`.

1. The app registers: `POST /api/oauth/register` `{ client_name, redirect_uris }` (https, localhost, or an app link; max 5) returns `{ client_id }`. It is a public client: no secret, PKCE (S256) is required.
2. The app sends the person's browser to `{site}/oauth/workspace?client_id&redirect_uri&response_type=code&code_challenge&code_challenge_method=S256&state`. That page (signed in) calls `GET /api/v1/oauth/request?client_id&redirect_uri` and gets `{ client: {id, name}, spaces: [{slug, name}], admin: boolean }`: the workspaces where the person may connect an assistant (`ai.connect`), and whether they are an admin.
3. The person picks a workspace and whether the app may change things, then the page calls `POST /api/v1/oauth/authorize` `{ clientId, redirectUri, codeChallenge, state?, target: {kind: "space", slug} | {kind: "admin"}, canWrite, deny? }` and gets `{ redirectTo }`, the app's address with `code` and `state` (or `error=access_denied` when `deny` is true). The page sends the browser there.
4. The app calls `POST /api/oauth/token` (form or JSON): `grant_type=authorization_code` with `code`, `code_verifier`, `redirect_uri`, `client_id`; later `grant_type=refresh_token` with `refresh_token`. It gets `{ access_token (cso_..., 1 hour), token_type: "Bearer", expires_in, refresh_token (30 days, used once and replaced) }`. A code works once and for 10 minutes.
5. The access token goes in `Authorization: Bearer` to `/api/mcp` or `/api/mcp/admin` and follows the same rules as a key. `GET .../keys` lists these under `apps: [{ id, name, connectedAt }]`; `DELETE /studio/spaces/:slug/connected-apps/:id` (or `/admin/connected-apps/:id`) disconnects the app and its tokens stop working at once.

OAuth safety rules: a refresh token is used once and replaced; if a used one comes back after 30 seconds the whole connection is revoked (inside 30 seconds it only gets `invalid_grant`, so two parallel refreshes by an honest app are fine). A refresh needs the `client_id` it was issued to. Redirect addresses must be https, a localhost address, or the link of a known app (cursor, vscode, vscode-insiders, windsurf, claude), with no user name or password. App names with control, invisible or right-to-left characters are refused. The daily cron also removes apps nobody connected, spent codes and tokens past their refresh time. `/api/mcp` and `/api/mcp/admin` answer 401 already at `initialize`.
