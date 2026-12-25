ALTER TABLE my_league_players ADD COLUMN award_profile jsonb;
--> statement-breakpoint
CREATE TABLE my_league_rankings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES my_leagues(id) ON DELETE CASCADE,
  game_number integer NOT NULL CHECK (game_number > 0),
  snapshot jsonb NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_my_league_rankings_game ON my_league_rankings(league_id, game_number);
