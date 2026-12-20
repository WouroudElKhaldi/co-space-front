// Drops everything in the local database so the migrations can run from scratch. Never runs in production.
import { Pool } from "pg";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to reset in production");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const pool = new Pool({ connectionString: url });
await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
await pool.end();
console.log("database reset");
