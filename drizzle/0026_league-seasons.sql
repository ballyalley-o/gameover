CREATE TABLE "my_league_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"league_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"game_number" integer NOT NULL,
	"home_team_id" uuid NOT NULL,
	"away_team_id" uuid NOT NULL,
	"status" "game_status" DEFAULT 'scheduled' NOT NULL,
	"home_score" integer,
	"away_score" integer,
	"sim_seed" integer,
	"result" jsonb,
	"played_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_my_league_games_different_teams" CHECK ("my_league_games"."home_team_id" <> "my_league_games"."away_team_id"),
	CONSTRAINT "ck_my_league_games_result" CHECK (("my_league_games"."status" = 'scheduled' AND "my_league_games"."home_score" IS NULL AND "my_league_games"."away_score" IS NULL AND "my_league_games"."result" IS NULL) OR ("my_league_games"."status" = 'completed' AND "my_league_games"."home_score" IS NOT NULL AND "my_league_games"."away_score" IS NOT NULL AND "my_league_games"."home_score" >= 0 AND "my_league_games"."away_score" >= 0 AND "my_league_games"."home_score" <> "my_league_games"."away_score" AND "my_league_games"."result" IS NOT NULL AND "my_league_games"."sim_seed" IS NOT NULL AND "my_league_games"."played_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "my_league_games" ADD CONSTRAINT "my_league_games_league_id_my_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."my_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_league_games" ADD CONSTRAINT "my_league_games_league_id_home_team_id_my_league_teams_league_id_id_fk" FOREIGN KEY ("league_id","home_team_id") REFERENCES "public"."my_league_teams"("league_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_league_games" ADD CONSTRAINT "my_league_games_league_id_away_team_id_my_league_teams_league_id_id_fk" FOREIGN KEY ("league_id","away_team_id") REFERENCES "public"."my_league_teams"("league_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_my_league_games_number" ON "my_league_games" USING btree ("league_id","game_number");--> statement-breakpoint
CREATE INDEX "idx_my_league_games_status" ON "my_league_games" USING btree ("league_id","status");