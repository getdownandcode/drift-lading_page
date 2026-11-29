import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const globalForDatabase = globalThis as typeof globalThis & {
  driftSql?: ReturnType<typeof postgres>;
};

const sql = globalForDatabase.driftSql ?? postgres(databaseUrl, { max: 5 });
if (process.env.NODE_ENV !== "production") globalForDatabase.driftSql = sql;

export const db = drizzle(sql, { schema });
