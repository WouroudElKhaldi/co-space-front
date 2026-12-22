# CoSpace

Find, rate and book coworking spaces: desks, private offices and meeting rooms. English and Arabic.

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
| `npm run db:reset` | Empties the local database (then run `db:migrate` and `db:seed`) |
| `npm run admin:make -- email` | Makes an existing user an admin |
| `npm run openapi` | Rebuilds `docs/openapi.json` after a route or schema change (a test fails when it is stale) |

## How it is laid out
- `src/app/api/v1` the routes: thin, they check who is asking and call a service.
- `src/features/<name>` `service.ts` (the rules), `repository.ts` (database queries), `policy.ts` (who may do what), `schema.ts` (what a request may contain).
- `src/db` the tables and migrations. Double bookings are refused by the database itself (an exclusion constraint on `occupancy`), not only by the code.
- `docs/api.md` every endpoint in words, `docs/openapi.json` the same as a machine-readable file.
