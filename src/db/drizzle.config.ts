import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config();

const NEON_DEFAULT_URL = "postgresql://neondb_owner:npg_CjRZNX6Iz1Mk@ep-plain-mouse-ayk3tcnz-pooler.c-5.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
const databaseUrl = (process.env.DATABASE_URL && process.env.DATABASE_URL.includes('neon.tech'))
  ? process.env.DATABASE_URL
  : process.env.NEON_DATABASE_URL || NEON_DEFAULT_URL;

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
