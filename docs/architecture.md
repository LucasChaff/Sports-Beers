# Architecture and data model

The browser loads classic scripts in the order declared in index.html. They share state and global functions so the existing inline handlers still work. The split preserves execution order. CSS lives in css/app.css. Component-specific inline styles remain inside templates.

| File under js/ | Responsibility |
| --- | --- |
| live.js | Public client configuration, shared state, ESPN polling and projected points |
| data.js | Initialization, data loading, league membership and filtering |
| scoring.js | Double Down and leaderboard calculations |
| realtime.js | Database change subscriptions, result banners and countdowns |
| helpers.js | Lock checks, prediction helpers and round scoring rules |
| actions.js | Player and prediction writes, avatars and tournament progression |
| views.js | Navigation, onboarding, standings, charts, picks, series and admin screens |
| bracket.js, profiles.js | Playoff tree, team logos, profiles, rules and MVP picker |
| notifications.js | Push permission, registration and subscription persistence |
| espn.js | Match identification, cached statistics and box scores |
| sync.js | Ranking snapshots, final results and scheduling |
| boot.js | Calls init after all scripts load |

The root sw.js handles incoming push events and notification clicks. Delivery requires a separate sender.

## Data flow

1. init restores local player state, loads Supabase records, computes standings, subscribes to changes and renders the selected view.
2. The browser matches ESPN teams by abbreviation and checks two calendar dates for overnight games. Active games trigger 30-second polling. A projected leaderboard uses the current leader as the hypothetical winner.
3. The final-result timer targets 12:46 local time while the page is running. It needs an active browser and is not a server job. The sync writes completed games, closes a series at four wins, calls recalculate_points and advances the winner.
4. Supabase Realtime listeners refresh the affected state. The browser computes displayed standings from predictions, results and settings.

## Supabase contract

Client contract cross-checked against PostgreSQL column metadata. Confirm actual constraints, data types, indexes and grants in the project's migrations before rebuilding the database.

| Object | Expected relationship or purpose |
| --- | --- |
| players | Player id, name, avatar and legacy PIN verifier |
| leagues, league_members | leagues.created_by refers to a player. Membership joins league_id and player_id |
| series, games | games.series_id refers to series.id. game_number orders games within a series |
| predictions | player_id and series_id identify a pick. game_predictions contains per-game choices alongside the series winner and length |
| champion_predictions, mvp_predictions | A player and playoff_round identify each tournament pick |
| double_down | A player selects one series for the tournament |
| settings, team_seeds | Key/value rules and configuration, team name to playoff seed mapping |
| push_subscriptions | player_id and browser subscription payload |
| teams | Team names, conferences and playoff seeds |
| leaderboard | Standings view with scoring breakdowns. The UI also computes its own standings |
| avatars | Storage bucket for profile images |
| recalculate_points | Database RPC called with p_series_id after results change |

Suggested uniqueness checks include league membership pairs, series/game number, player/series picks and one bonus per player per tournament. Verify the database scoring function matches the browser, especially Double Down and round-specific bonuses.
