ALTER TABLE "my_league_players" ADD COLUMN "nba_player_id" integer;--> statement-breakpoint
ALTER TABLE "my_league_players" ADD COLUMN "photo_url" varchar(1000);--> statement-breakpoint
ALTER TABLE "my_leagues" ADD COLUMN "roster_size" smallint DEFAULT 12 NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "nba_player_id" integer;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "photo_url" varchar(1000);