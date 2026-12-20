import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// Tests run in their own database ("<name>_test"), so the rows they make never show up in the dev site.
// It is created on first use and brought up to date with the migrations every run.
export default async function setup() {
  const test = new URL(process.env.DATABASE_URL!);
  const name = test.pathname.slice(1);
  const admin = new pg.Client({ connectionString: Object.assign(new URL(test), { pathname: "/postgres" }).toString() });
  await admin.connect();
  try {
    const found = await admin.query("select 1 from pg_database where datname = $1", [name]);
    if (found.rowCount === 0) await admin.query(`create database "${name.replace(/"/g, "")}"`);
  } finally {
    await admin.end();
  }
  const pool = new pg.Pool({ connectionString: test.toString() });
  await migrate(drizzle(pool), { migrationsFolder: "./src/db/migrations" });
  await pool.end();
}
