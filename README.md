# CoSpace

Find, rate and book coworking spaces: desks, private offices and meeting rooms. English and Arabic.

The first version (2024, Codi bootcamp final project) is kept under the `v1` tag. This is the rebuild.

**Built with:** Next.js 16, React 19, TypeScript, Tailwind 4, next-intl, Vitest.

## Run it
```bash
npm install
docker compose up -d     # Postgres
cp .env.example .env.local
npm run dev              # http://localhost:3000
```

## Checks
```bash
npm run typecheck
npm run lint
npm test
```
