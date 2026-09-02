CREATE TABLE IF NOT EXISTS "checkin_locations" (
	"id" text PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"latitude" real NOT NULL,
	"longitude" real NOT NULL,
	"raio_metros" integer DEFAULT 100 NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_checkin_locations_ativo" ON "checkin_locations" ("ativo");
