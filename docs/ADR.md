# Architecture Decision Records (ADRs)

Key architectural decisions for quizcord. Each ADR has:
- ID, Date (ISO), Status: Accepted | Proposed | Superseded | Deprecated
- Context, Decision, Rationale (Pros, Cons, Alternatives), Consequences, Follow-ups

**Accepted** = decided by the project owner. **Proposed** = a default that stands until someone objects.

## Index
| ID | Title | Status | Date |
|----|-------|--------|------|
| ADR-001 | TypeScript Monorepo with pnpm Workspaces and Turborepo | Accepted | 2026-12-17 |
| ADR-002 | Supabase as Backend; Row Level Security as the Authorization Layer | Accepted | 2026-12-17 |
| ADR-003 | Discord OAuth as the Only Sign-in Method | Accepted | 2026-12-17 |
| ADR-004 | Discord Bot over REST Only, No Gateway Connection | Accepted | 2026-12-17 |
| ADR-005 | Next.js on Vercel; Route Handlers as the Server Layer | Accepted | 2026-12-17 |
| ADR-006 | Multi-Guild Tenancy: Every Quiz Belongs to One Guild | Accepted | 2026-12-17 |
| ADR-007 | App-Managed Team Roles in Discord | Accepted | 2026-12-17 |
| ADR-008 | One Shared Answer Sheet per Team and Round; Last Save Wins | Accepted | 2026-12-17 |
| ADR-009 | Scoring as an Append-Only Ledger of Typed Score Entries | Accepted | 2026-12-17 |
| ADR-010 | Two Supabase Projects: Staging and Production | Accepted | 2026-12-17 |
| ADR-011 | CI/CD with GitHub Actions; Migrate Before Deploy | Accepted | 2026-12-17 |
| ADR-012 | Test Strategy: Unit, Database (RLS), End-to-End | Accepted | 2026-12-17 |
| ADR-013 | No Automatic Round Deadlines; Daily Vercel Cron for Retention | Accepted | 2026-12-19 |
| ADR-014 | Discord-Submitted Rounds Are Read Live, Never Stored | Accepted | 2026-12-19 |
| ADR-015 | Discord Channels Created Up Front, Hidden Until Release | Accepted | 2026-12-19 |
| ADR-016 | 30-Day Answer Retention, DM Warnings, Browser-Built Zip Export | Accepted | 2026-12-19 |
| ADR-017 | English UI Through i18n; AGPL-3.0 Licence | Accepted | 2026-12-19 |
| ADR-018 | Extra Awards in the Same Ledger; Person Points Follow the Person | Accepted | 2026-12-19 |
| ADR-019 | Bot-Managed Organisation Channels: Team Voice and Custom Channels | Accepted | 2026-12-19 |
| ADR-020 | One Quizmaster per Quiz in v1 | Accepted | 2026-12-19 |

---
## ADR-001: TypeScript Monorepo with pnpm Workspaces and Turborepo
- Status: Accepted
- Date: 2026-12-17
### Context
The app has a web front end, server logic, a Discord client and a database schema. They share types
(quiz, round, answer sheet). It is a small app with one developer.
### Decision
One repository with pnpm workspaces and Turborepo:
```
apps/web            Next.js app (UI + route handlers, incl. Discord interactions endpoint)
packages/core       domain types, scoring, validation (zod) — no I/O
packages/discord    typed Discord REST client with rate-limit handling
packages/db         generated Supabase types + query helpers
supabase/           migrations, seed, RLS tests (Supabase CLI layout)
```
### Rationale
- Pros: one PR changes schema, types and UI together; Turborepo caches builds and tests and only
  re-runs what a change affects; shared zod schemas validate the same way in the browser and on the server.
- Cons: workspace tooling to learn; one CI pipeline must cover everything.
- Alternatives: separate repos (too much overhead for one person); a single Next.js app without
  packages (works, but scoring and the Discord client become hard to unit-test in isolation).
### Consequences
- `packages/core` must stay pure (no network, no DB) so that it is fast to test.

---
## ADR-002: Supabase as Backend; Row Level Security as the Authorization Layer
- Status: Accepted
- Date: 2026-12-17
### Context
We need Postgres, auth, file storage and live updates on a free tier.
### Decision
Use Supabase: Postgres, Auth (Discord provider), Storage (images) and Realtime (round release,
teammate saves, present mode). Every table has RLS enabled. Policies use helper SQL functions
(`is_quizmaster(guild_id)`, `is_team_member(team_id)`). The browser talks to Supabase directly with
the user's JWT for reads and simple writes. Anything that needs Discord or the service role runs in
server route handlers.
### Rationale
- Pros: one free service covers four needs; RLS means a bug in UI code cannot leak another team's
  answers, because the database refuses; schema lives as SQL migrations in git.
- Cons: RLS policies are code that needs its own tests (ADR-012); vendor features (Realtime, Storage
  policies) are Supabase-specific.
- Alternatives: Firebase (NoSQL; scoring and joins are awkward); Neon + Auth.js + S3-like storage
  (more parts to wire and host); PocketBase (needs an always-on server).
### Consequences
- The service-role key bypasses RLS. It is only used in server code, never shipped to the browser,
  and every use is preceded by an explicit check.
### Follow-ups
- Production note: the free tier pauses a project after about a week with no activity. The first
  request after a pause fails until the project is restored from the dashboard. Accept this for a
  portfolio app, and check the dashboard before a quiz night.

---
## ADR-003: Discord OAuth as the Only Sign-in Method
- Status: Accepted
- Date: 2026-12-17
### Context
Every user (quizmaster or participant) is already on Discord, and the app needs their Discord id to
assign roles.
### Decision
Supabase Auth with the Discord provider only, scopes `identify guilds`.
### Rationale
- Pros: no passwords or e-mail delivery to run; the Discord id comes with the login; one click for users.
- Cons: users without Discord cannot use the app (acceptable: the product is for Discord servers).
- Alternatives: e-mail magic link (free-tier e-mail cap, needs SMTP); passkeys (more own code).
### Consequences
- Permissions are checked with the bot token, not the user's OAuth token: Supabase does not refresh
  provider tokens (see SPECS §4).
- No `email` scope: the app stores no e-mail addresses. Notifications go out as bot DMs (ADR-016).

---
## ADR-004: Discord Bot over REST Only, No Gateway Connection
- Status: Accepted
- Date: 2026-12-17
### Context
Classic bots keep a WebSocket (gateway) connection open around the clock. Free hosting either
forbids that or puts idle processes to sleep.
### Decision
The bot is an identity plus a token, not a process. All actions (post questions, manage roles and
channels, look up members) are REST calls from serverless route handlers. Slash commands, when added,
use Discord's HTTP interactions endpoint, which Discord calls like a webhook.
### Rationale
- Pros: runs entirely on serverless free tiers; nothing to keep alive; nothing to restart.
- Cons: the app cannot react to Discord events (e.g. a member leaving the server) as they happen. It
  checks on demand instead (cached membership, SPECS §4).
- Alternatives: gateway bot with discord.js on a small VM (always-on cost and operations work).
### Consequences
- The *Server Members* privileged intent must be enabled in the Discord developer portal for member
  search. Discord requires verification only beyond 100 servers.

---
## ADR-005: Next.js on Vercel; Route Handlers as the Server Layer
- Status: Accepted
- Date: 2026-12-17
### Context
The server-side code (Discord calls, service-role operations) needs to run somewhere for free.
### Decision
Host `apps/web` on Vercel (Hobby). Server logic lives in Next.js route handlers and server actions in
the same app.
### Rationale
- Pros: one deployable; preview deployment per PR; familiar stack.
- Cons: Vercel Hobby is for non-commercial use only (fine for a portfolio, must change if it ever
  makes money); function duration limits (bulk Discord work must stay short or be split).
- Alternatives: Supabase Edge Functions (Deno, a second runtime and deploy target); Cloudflare
  Workers/Pages (generous free tier, but Next.js support needs an adapter).

---
## ADR-006: Multi-Guild Tenancy: Every Quiz Belongs to One Guild
- Status: Accepted
- Date: 2026-12-17
### Context
Any Discord server can add the bot.
### Decision
`guild_id` is part of every quiz. Authorization always resolves through it: quizmaster =
owner, *Manage Server* or a configured QM role in that guild.
### Rationale
- Pros: data is scoped by tenant from day one (adding it later means migrating every table and policy);
  permissions follow what server admins already manage in Discord.
- Cons: every policy joins through the quiz to the guild.
- Alternatives: single-server app with the guild id in config (simpler, but a later migration).

---
## ADR-007: App-Managed Team Roles in Discord
- Status: Accepted
- Date: 2026-12-17
### Context
Teams should have Discord roles ("Team A", "Team B") whose name and colour the quizmaster can change.
### Decision
The app owns the team roles: it creates, renames, recolours, assigns and deletes them over REST. It
stores `discord_role_id` per team. Changes made by hand in Discord are not synced back. The app is the
source of truth and overwrites on the next edit.
### Rationale
- Pros: everything happens in one place (the app); role cleanup after the quiz is one action.
- Cons: the bot's role must be above the team roles (Discord's role hierarchy). The UI checks this and
  explains how to fix it.
- Alternatives: the QM manages roles in Discord and maps them in the app (more manual steps).

---
## ADR-008: One Shared Answer Sheet per Team and Round; Last Save Wins
- Status: Accepted
- Date: 2026-12-17
### Context
Any team member may submit. Teams may edit until the round closes. Only the latest submission time
counts (for the first bonus).
### Decision
One `answer_sheets` row per (round, team), replaced on each save. `submitted_at` is set by the
database (`now()`) on every save. Clients send the `version` they edited. A mismatch returns a conflict
and lets the user choose to overwrite or reload. No history is kept.
### Rationale
- Pros: simple model that matches the rules; server time prevents clients from faking being first.
- Cons: no audit trail of earlier answers (explicitly not wanted).
- Alternatives: append-only submissions (history nobody asked for); a captain-only submit (rejected).

---
## ADR-009: Scoring as an Append-Only Ledger of Typed Score Entries
- Status: Accepted
- Date: 2026-12-17
### Context
Points can be any number, also negative or above the max. Correct-answer points, funny points and
first-bonus points must be told apart.
### Decision
Scores are rows in `score_entries` with `kind ∈ {correct, funny, first, adjustment, extra}` and `numeric` points.
Totals are sums. First-bonus rows are generated when a round closes and can be edited like any other row.
### Rationale
- Pros: any rule the QM makes up fits; the scoreboard split is a simple `GROUP BY kind`; easy to unit-test.
- Cons: no constraint can stop a typo of 100 instead of 1 (the UI highlights values above the question's max).

---
## ADR-010: Two Supabase Projects: Staging and Production
- Status: Accepted
- Date: 2026-12-17
### Context
Supabase's free tier allows two projects. Supabase branching is a paid feature.
### Decision
`quizcord-staging` backs Vercel preview deployments and a test Discord server. `quizcord-prod` backs
production. Local development uses the Supabase CLI stack (Docker).
### Rationale
- Pros: migrations reach a real hosted database before prod; preview deploys never touch prod data.
- Cons: two sets of secrets; staging also pauses when idle.
- Alternatives: prod only plus local (cheaper to run, but the first hosted run of a migration is in prod).

---
## ADR-011: CI/CD with GitHub Actions; Migrate Before Deploy
- Status: Accepted
- Date: 2026-12-17
### Context
Every push to `main` should update production automatically.
### Decision
- **Pull request:** install → lint → typecheck → unit tests → start a local Supabase stack →
  apply migrations → RLS tests → Playwright e2e → apply migrations to staging → Vercel preview deploy.
- **Push to `main`:** the same checks, then `supabase db push` to prod, then the production deploy
  (Vercel CLI from the workflow, Vercel's Git auto-deploy turned off), then registering slash commands.
- Migrations follow **expand → migrate → contract**: a migration must work with the code that is
  still running (add a column first, ship code using it, drop the old column in a later release).
### Rationale
- Pros: the database is never behind the code that needs it; one pipeline does everything in a known order.
- Cons: deploys from Actions instead of Vercel's own Git integration (slightly more setup).
- Alternatives: Vercel Git auto-deploy plus a separate migration job (they race, and new code can
  hit an old schema).
### Consequences
- Secrets in GitHub Actions: `SUPABASE_ACCESS_TOKEN`, DB passwords, `VERCEL_TOKEN`,
  Discord bot token per environment. Use GitHub Environments (`staging`, `production`) so prod secrets
  are only available to jobs on `main`.

---
## ADR-012: Test Strategy: Unit, Database (RLS), End-to-End
- Status: Accepted
- Date: 2026-12-17
### Decision
- **Unit (Vitest):** `packages/core` (scoring, first-bonus ranking, validation) and `packages/discord`
  (against recorded HTTP responses, incl. 429 handling).
- **Database (pgTAP via `supabase test db`):** every RLS policy, tested as each actor (QM, member of
  team A, member of team B, signed-out user). For example: team B cannot read team A's sheet, and teams
  never read `question_answers`.
- **End-to-end (Playwright):** sign-in is stubbed with a test session (real Discord OAuth cannot run
  in CI); Discord REST is mocked at the HTTP layer. Flows: signup → team → release → submit → mark → scoreboard.
### Rationale
- RLS is the security boundary, so it gets the most direct tests. E2E covers the wiring, not every rule.

---
## ADR-013: No Automatic Round Deadlines; Daily Vercel Cron for Retention
- Status: Accepted
- Date: 2026-12-19
### Context
Nothing in the stack runs all the time (ADR-004). Automatic round deadlines would need a scheduler
with minute precision; retention needs a daily job.
### Decision
Rounds are closed by the QM only. Retention (DM notices, purge) runs once a day through Vercel Cron
(the Hobby plan allows daily jobs). It calls a route handler that checks `CRON_SECRET`.
### Rationale
- Pros: all logic stays in TypeScript; no scheduler inside the database; one fewer moving part
  during a live quiz.
- Cons: no countdown rounds; Hobby cron may run at any time within its hour.
- Alternatives: Supabase `pg_cron` + `pg_net` (minute precision, but logic split between SQL and
  route handlers; rejected together with automatic deadlines); GitHub Actions schedule (can lag a lot).
### Consequences
- The daily job must be idempotent: `retention_notices` records what was sent so a rerun never DMs twice.

---
## ADR-014: Discord-Submitted Rounds Are Read Live, Never Stored
- Status: Accepted
- Date: 2026-12-19
### Context
Some rounds (e.g. an art round) are answered with images, music or live demos in Discord. Copying
those files would use up the free storage.
### Decision
Rounds with `submission_mode = discord` have no answer sheet. The QM's view reads the round channel
through the bot when it is opened. A post counts when it has an attachment of an allowed kind or a
link; text-only posts are ignored. Posts are assigned to teams by their author's team. Nothing is
written to the database; only the zip export fetches the files, at download time.
### Rationale
- Pros: no storage use; Discord is the natural place for live and media-heavy answers.
- Cons: needs the privileged Message Content intent; posts deleted in Discord are gone for the app
  too; no first bonus (there is no single "done" moment), so the QM gives it by hand.

---
## ADR-015: Discord Channels Created Up Front, Hidden Until Release
- Status: Accepted
- Date: 2026-12-19
### Context
If the website is down during a quiz night, the quiz must still be runnable in Discord.
### Decision
Quiz setup creates the quiz category and every round channel, hidden from team roles. Release makes
a channel visible. Questions can be posted when released (`live`) or ahead of time into the hidden
channel (`prepost`), so that release is only a visibility change.
### Rationale
- Pros: the Discord side of the quiz exists before the night; with `prepost` the QM can reveal
  rounds by hand in Discord's channel settings if the app is unreachable.
- Cons: more channels to tidy up (the cleanup action deletes the category); `prepost` cannot release
  one question at a time.

---
## ADR-016: 30-Day Answer Retention, DM Warnings, Browser-Built Zip Export
- Status: Accepted
- Date: 2026-12-19
### Context
The free tier has 1 GB of storage. Quizmasters want to keep their quiz data.
### Decision
- Answer sheets and answer images are deleted 30 days after the quiz finishes, exported or not.
  Quizzes, questions and scores are kept.
- Hosts get bot DMs on days 2, 10, 20 and 29 until the quiz is exported.
- The export zip is built in the browser by streaming files from signed URLs and a Discord-proxy route.
### Rationale
- Pros: storage use stays predictable; no e-mail provider, domain or stored e-mail addresses; the export
  runs on the user's machine, not within serverless memory and time limits.
- Cons: DMs can be blocked by user settings (fallback: banner on the quiz page); a browser zip of a
  large quiz depends on the user's connection staying up.
- Alternatives: e-mail via a provider (needs a domain and stores personal data); server-side zip
  (hits function limits).

---
## ADR-017: English UI Through i18n; AGPL-3.0 Licence
- Status: Accepted
- Date: 2026-12-19
### Decision
- All UI strings go through `next-intl` with English as the only locale for now.
- The repository is public under **AGPL-3.0**: anyone who runs a modified version as a service must
  publish their source.
### Rationale
- Adding a language later is translation work only, not a rewrite.
- AGPL keeps hosted forks open. It deters some commercial reuse, which is acceptable for this project.

---
## ADR-018: Extra Awards in the Same Ledger; Person Points Follow the Person
- Status: Accepted
- Date: 2026-12-19
### Context
Quizzes have awards outside the rounds ("Best dressed", "Funniest team"). Winners can be teams or
single people, mixed, across teams. Their points count toward team totals.
### Decision
`extra_awards` holds the categories. Each winner is a `score_entries` row of kind `extra` with
`extra_award_id` and exactly one of `team_id`, `user_id` (person) or `guest_name` (typed name, no
team). Person points are counted for the person's **current** team when totals are computed.
### Rationale
- Pros: one ledger, one way to total and publish scores; the scoreboard groups by award without
  special cases; points given to a person follow that person, as the owner expects.
- Cons: moving a person changes two team totals; the owner corrects with `adjustment` entries if
  that is not wanted. Guest names never count for a team.
- Alternatives: store the team at award time (totals stable, but points stay behind when someone
  moves); a separate award-winners table (two sources of points to keep in sync).

---
## ADR-019: Bot-Managed Organisation Channels: Team Voice and Custom Channels
- Status: Accepted
- Date: 2026-12-19
### Context
Running a quiz night also means info channels, a costume contest channel and somewhere for each team to talk.
### Decision
Discord setup for a quiz also creates one voice channel per team (`team_only` by default or
`everyone_sees`) and the QM's custom text/voice channels in the quiz category. Custom channels
default to participants read-only; the quiz owner can always read and post. These channels are for
organisation only and have no links to rounds, the slideshow or scoring.
### Rationale
- Pros: the whole Discord layout of a quiz comes from one setup click and goes away with one cleanup click.
- Cons: more permission overwrites to get right; covered by the same Discord client tests as roles.

---
## ADR-020: One Quizmaster per Quiz in v1
- Status: Accepted
- Date: 2026-12-19
### Context
Several quizmasters editing questions, marking and awards at the same time would need conflict
handling everywhere.
### Decision
Only the quiz owner (its creator, while still a QM of the guild) can edit and run a quiz. Other QMs
create their own quizzes. Multiple QMs per quiz is a possible future addition (SPECS §14).
### Rationale
- Pros: no edit races between quizmasters; simpler RLS (`is_quiz_owner`); retention DMs have one recipient.
- Cons: no help with marking on a big night; if the owner loses QM rights, nobody can run the quiz
  until ownership transfer exists.
### Consequences
- Keep the door open: tables that a co-host would edit get a `version` column when they are built,
  so optimistic checks can be added later without migrating data.
