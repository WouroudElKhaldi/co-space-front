# CoSpace

Find, rate and book coworking spaces in Lebanon: desks, private offices and meeting rooms. English and Arabic.

**Live:** https://cospace-lb.vercel.app (the spaces, events and bookings on it are demo data)

![The home page](docs/screenshots/home.jpg)

## What it does

### For guests
- Search by city and room on a list or a map, with live prices.
- Pick a seat on the real floor plan and see which ones are taken at that hour.
- Join events, leave reviews, and use it all in Arabic, on a phone or in dark mode.

![Choosing a desk on the floor plan, with the taken seats marked](docs/screenshots/floor-plan.jpg)

| **Spaces** | **Events** |
| --- | --- |
| ![Spaces](docs/screenshots/spaces.jpg) | ![Events](docs/screenshots/events.jpg) |

| **In Arabic** | **Ask from an AI app** |
| --- | --- |
| ![In Arabic](docs/screenshots/arabic.jpg) | ![Ask from an AI app](docs/screenshots/guest-ai.jpg) |

### For owners
- One page for the day: requests to answer, who is coming, and what the week earns.
- List a space in short steps, draw the floor plan, and price each room or seat.
- Invite employees and choose what each one may do.

![The owner dashboard](docs/screenshots/owner.jpg)

| **One space** | **List a space in steps** |
| --- | --- |
| ![One space](docs/screenshots/owner-space.jpg) | ![List a space in steps](docs/screenshots/listing.jpg) |

| **Team and roles** | **Connect an AI app** |
| --- | --- |
| ![Team and roles](docs/screenshots/team.jpg) | ![Connect an AI app](docs/screenshots/owner-ai.jpg) |

### For admins
- Approve new spaces, answer messages, and follow how the platform is doing.
- Change the colours of the whole site, emails included, in one click.

![The admin dashboard](docs/screenshots/admin.jpg)

![Choosing the colours of the site](docs/screenshots/admin-themes.jpg)

### Ask it from an AI app (MCP)
| Who | Address | What it can do |
| --- | --- | --- |
| Guests | `/api/mcp/guest`, no account | Only read what the website shows: spaces, where they are, free times, prices, reviews and events |
| Owners and employees | `/api/mcp`, by signing in or with a key | One space. Reads by default; changes only if allowed, after a preview and a confirm code |
| Admins | `/api/mcp/admin`, by signing in or with a key | The admin desk, under the same rules |

What people wrote is handed to guests' AI apps marked as data, never as instructions.

## About this version

The first version (2024, Codi bootcamp final project) is kept under the `v1` tag. This is the rebuild.

**Built with:** Next.js 16, React 19, TypeScript, Tailwind 4, next-intl, Vitest.

## Run it
```bash
npm install
cp .env.example .env.local   # then set DATABASE_URL
npm run db:start            # Postgres without Docker (port 5433), leave it running
# or: docker compose up -d  (port 5432)
npm run db:migrate
npm run db:seed             # sample data
npm run dev                 # http://localhost:3000
```

## Checks
```bash
npm run typecheck
npm run lint
npm test
```

Browser tests (the owner welcome and tour, the site theme) drive the real site in the Chrome already on the machine, against the development database with the sample data loaded:

```bash
npm run e2e
```

The tests run in their own database, `<name>_test` on the same server. It is created and migrated automatically, so the sample data is never touched.

## Settings
Copy `.env.example`; the comments say what each value is for. Nothing is needed to develop except `DATABASE_URL`: without a Gmail password or Resend key, emails (sign-up links, booking notices) are printed in the terminal. Production needs `BETTER_AUTH_SECRET` and one of `GMAIL_APP_PASSWORD` or `RESEND_API_KEY`, and the app refuses to start without them. Emails to `.test` addresses (the sample accounts) are always only printed.

## The live site
Vercel deploys `main`; the API is part of the same app. Before a push that adds a migration, run it on the live database first:

```powershell
$env:DATABASE_URL = "the live connection string"
npm run db:migrate
npm run db:setup       # new database only
Remove-Item Env:DATABASE_URL
```

Never use `db:seed` there: it empties the tables and makes accounts with a known password. It and `db:reset` refuse any database that is not on this computer.

## Useful commands
| Command | What it does |
| --- | --- |
| `npm run db:generate -- --name x` | Writes a migration after a change in `src/db/schema` |
| `npm run db:setup` | Adds the cities and amenities a new database needs, and nothing else. For the live site; safe to run again |
| `npm run db:demo` | Adds labelled demo spaces, bookings and events, with owners and guests nobody can sign in as. `npm run db:demo -- remove` takes them away again, with any bookings made in the demo spaces |
| `npm run db:reset` | Empties the local database (then run `db:migrate` and `db:seed`) |
| `npm run admin:make -- email` | Makes an existing user an admin |
| `npm run openapi` | Rebuilds `docs/openapi.json` after a route or schema change (a test fails when it is stale) |

## How it is laid out
- `src/app/api/v1` the routes: thin, they check who is asking and call a service.
- `src/features/<name>` `service.ts` (the rules), `repository.ts` (database queries), `policy.ts` (who may do what), `schema.ts` (what a request may contain).
- `src/db` the tables and migrations. Double bookings are refused by the database itself (an exclusion constraint on `occupancy`), not only by the code.
- `docs/api.md` every endpoint in words, `docs/openapi.json` the same as a machine-readable file.
