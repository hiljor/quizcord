# quizcord

Live team quizzes for Discord servers: build a quiz in the web app, post questions to Discord, collect
team answers on the web, mark and present the scoreboard.

Status: design phase. See [docs/index.md](docs/index.md).

Licensed under [AGPL-3.0](LICENSE).

## Development

Requirements: Node 24+, pnpm (version pinned in `package.json`), Docker for the local Supabase stack.

```sh
pnpm install
pnpm dev        # web app on http://localhost:3000
pnpm test       # unit tests
pnpm lint && pnpm typecheck
pnpm db:start   # local Supabase (needs Docker; Discord credentials in supabase/.env, see supabase/.env.example)
```
