// A real Postgres server without Docker. Same user and database as compose.yaml. Port 5433 because Windows can refuse 5432.
// Usage: npm run db:start   (leave it running, stop with Ctrl+C)
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const dir = ".pgdata";
const port = Number(process.env.PGPORT ?? 5433);
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "cospace",
  password: "cospace",
  port,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

if (!existsSync(`${dir}/PG_VERSION`)) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase("cospace");
} catch {
  // already exists
}
console.log(`Postgres ready on postgres://cospace:cospace@localhost:${port}/cospace`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
