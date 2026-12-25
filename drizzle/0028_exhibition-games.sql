CREATE TABLE "exhibition_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"seed" integer NOT NULL,
	"live" jsonb,
	"result" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_exhibition_state" CHECK (("exhibition_games"."live" IS NULL) <> ("exhibition_games"."result" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "exhibition_games" ADD CONSTRAINT "exhibition_games_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_exhibition_user" ON "exhibition_games" USING btree ("user_id","created_at");