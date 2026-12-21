-- Review rows returned before applying migration 0022. Do not silently delete duplicates.
SELECT league_id, owner_user_id, count(*) AS owned_teams
FROM my_league_teams WHERE owner_user_id IS NOT NULL
GROUP BY league_id, owner_user_id HAVING count(*) > 1;

SELECT r.id AS roster_id, r.league_id AS roster_league, t.league_id AS team_league, p.league_id AS player_league
FROM my_league_rosters r
JOIN my_league_teams t ON t.id = r.league_team_id
JOIN my_league_players p ON p.id = r.league_player_id
WHERE r.league_id <> t.league_id OR r.league_id <> p.league_id;

SELECT l.id AS league_id, l.max_user, count(m.id) AS accepted_members
FROM my_leagues l LEFT JOIN my_league_memberships m ON m.league_id = l.id AND m.status = 'accepted'
GROUP BY l.id, l.max_user HAVING l.max_user IS NOT NULL AND (l.max_user < 1 OR count(m.id) > l.max_user);
