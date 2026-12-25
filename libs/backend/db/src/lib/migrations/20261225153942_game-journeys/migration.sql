CREATE TABLE "game_journeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"route_id" text NOT NULL,
	"preparation_id" text,
	"seed" bigint NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	CONSTRAINT "game_journeys_route_id_check" CHECK (char_length("route_id") BETWEEN 1 AND 64),
	CONSTRAINT "game_journeys_preparation_id_check" CHECK ("preparation_id" IS NULL OR char_length("preparation_id") BETWEEN 1 AND 64),
	CONSTRAINT "game_journeys_seed_check" CHECK ("seed" BETWEEN 0 AND 4294967295),
	CONSTRAINT "game_journeys_claimed_at_check" CHECK ("claimed_at" IS NULL OR "claimed_at" >= "started_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "game_journeys_unclaimed_key" ON "game_journeys" ("user_id") WHERE "claimed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "game_journeys_user_started_idx" ON "game_journeys" ("user_id","started_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "game_journeys" ADD CONSTRAINT "game_journeys_user_id_auth_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE;