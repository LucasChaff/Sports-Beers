# Sports & Beers | NBA Playoffs 2026

A mobile-first web app for running an NBA playoff prediction league. Pick individual games, call each series in four to seven games, and see how a live score would change the standings if the game ended now.

**JavaScript · HTML · CSS · Supabase · ESPN data · Web Push**

| Standings | Series picks | Results |
| --- | --- | --- |
| ![Ranked players and points](docs/images/leaderboard.png) | ![Winner and series length choices](docs/images/predictions.png) | ![Completed series with game results](docs/images/series.png) |

Screenshots use fictional participants and sample matchups. The app scores human picks. Live standings show a conditional scenario, not a forecast.

## How it works

- Join a league and compare your results with league members or the global leaderboard.
- Pick winners, series lengths, the champion and MVP. Use a single Double Down during the playoffs.
- Follow the bracket and open a game to see quarter scores and player statistics.
- During live play, the browser polls ESPN every 30 seconds. Final results follow a separate scheduled sync.

## Preview without a database

From the repository root, run the following in a Python virtual environment.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/preview.py
```

This renders six views in headless Chromium and regenerates the three images above. Requests are intercepted locally. No accounts, production data or API keys are needed. Set CHROMIUM_PATH to use an existing compatible Chromium executable.

## Run with your own backend

1. Read the [security review](docs/security.md) first. Use an isolated Supabase project. This snapshot retains the original public client configuration. Opening the normal app can trigger writes.
2. Configure the [database and services](docs/architecture.md) and replace the public Supabase URL, publishable key and Web Push public key in `js/live.js`. Keep private keys on the server. The original database migrations and push sender are outside this repository.
3. Run `python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/. No JavaScript build step is required.
4. For deployment, serve the repository root over HTTPS. Keep the script order and relative paths intact. Test scoring, permissions, subscriptions and the notification click target on staging before publishing.

[Architecture and data model](docs/architecture.md) · [Security review](docs/security.md) · [Read-only SQL checks](docs/review.sql)
