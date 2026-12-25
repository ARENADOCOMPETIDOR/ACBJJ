import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config();

// Optional local PostgreSQL connection for Drizzle tooling. Production app data uses Cloudflare D1.
const databaseUrl = process.env.DATABASE_URL || "";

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
