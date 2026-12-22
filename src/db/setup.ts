// Adds the cities and amenities a new database needs. Safe to run again: it only adds what is missing, and makes no accounts.
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { AMENITIES, CITIES } from "./reference-data";
import { amenities, cities } from "./schema/index";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

async function main() {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);
  const newCities = await db.insert(cities).values(CITIES).onConflictDoNothing({ target: cities.slug }).returning({ id: cities.id });
  const newAmenities = await db.insert(amenities).values(AMENITIES).onConflictDoNothing({ target: amenities.slug }).returning({ id: amenities.id });
  await pool.end();
  console.log(`added ${newCities.length} cities and ${newAmenities.length} amenities`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
