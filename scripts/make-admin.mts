// Makes an existing user an admin. Usage: npm run admin:make -- someone@example.com
import { Pool } from "pg";

const email = process.argv[2];
if (!email) throw new Error("Usage: npm run admin:make -- email");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const pool = new Pool({ connectionString: url });
const result = await pool.query(`update "user" set role = 'admin', updated_at = now() where lower(email) = lower($1) returning email`, [email]);
await pool.end();
if (result.rowCount === 0) throw new Error(`No user with email ${email}`);
console.log(`${result.rows[0].email} is now an admin`);
