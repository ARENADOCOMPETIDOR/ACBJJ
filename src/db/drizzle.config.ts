import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config();

const databaseUrl = (process.env.DATABASE_URL && process.env.DATABASE_URL.includes('neon.tech'))
  ? process.env.DATABASE_URL
  : (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || "");

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials: {
    url: databaseUrl,
    ssl: { rejectUnauthorized: false },
  },
  verbose: true,
});
