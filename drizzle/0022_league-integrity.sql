CREATE UNIQUE INDEX "uq_my_league_players_league_id" ON "my_league_players" USING btree ("league_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_my_league_teams_league_owner" ON "my_league_teams" USING btree ("league_id","owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_my_league_teams_league_id" ON "my_league_teams" USING btree ("league_id","id");--> statement-breakpoint
ALTER TABLE "my_league_rosters" ADD CONSTRAINT "fk_roster_team_league" FOREIGN KEY ("league_id","league_team_id") REFERENCES "public"."my_league_teams"("league_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "my_league_rosters" ADD CONSTRAINT "fk_roster_player_league" FOREIGN KEY ("league_id","league_player_id") REFERENCES "public"."my_league_players"("league_id","id") ON DELETE cascade ON UPDATE no action;
