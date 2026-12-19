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
| ADR-008 | One Shared Answer Sheet per Team and Round; Autosaved Draft, Last Submit Wins | Accepted | 2026-12-17 |
| ADR-009 | Scoring as a Ledger of Typed Score Entries | Accepted | 2026-12-17 |
| ADR-010 | Two Supabase Projects: Staging Tracks main, and Production | Accepted | 2026-12-17 |
| ADR-011 | CI/CD with GitHub Actions; Migrate Before Deploy | Accepted | 2026-12-17 |
| ADR-012 | Test Strategy: Unit, Database (RLS), End-to-End | Accepted | 2026-12-17 |
| ADR-013 | No Automatic Round Deadlines; Daily Vercel Cron for Retention | Accepted | 2026-12-19 |
| ADR-014 | Discord-Submitted Rounds Are Read Live, Never Stored | Accepted | 2026-12-19 |
| ADR-015 | Discord Channels Created Up Front, Hidden Until Release | Accepted | 2026-12-19 |
| ADR-016 | 30-Day Answer Retention, DM Warnings, Browser-Built Zip Export | Accepted | 2026-12-19 |
| ADR-017 | English UI Through i18n; AGPL-3.0 Licence | Accepted | 2026-12-19 |
| ADR-018 | Extra Awards in the Same Ledger; Person Points Follow the Person Until Final Publish | Accepted | 2026-12-19 |
| ADR-019 | Bot-Managed Organisation Channels: Team Voice and Custom Channels | Accepted | 2026-12-19 |
| ADR-020 | One Quizmaster per Quiz in v1, with Ownership Transfer | Accepted | 2026-12-19 |
| ADR-021 | Trusted Discord Identity and Identifier Conventions | Accepted | 2026-12-19 |
| ADR-022 | Membership Cache Is a Security Check with a TTL and a Grace Window | Accepted | 2026-12-19 |
| ADR-023 | Discord Sync: Database First, Reconciling Reruns, Resumable Steps | Accepted | 2026-12-19 |
| ADR-024 | State Changes and Answer Writes Only Through RPCs | Accepted | 2026-12-19 |
| ADR-025 | Deleting People: Anonymise, Explicit ON DELETE, Purge Personal Answers | Accepted | 2026-12-19 |
| ADR-026 | One Participant Role per Quiz; Fixed Permission Matrix; 50-Channel Limit | Accepted | 2026-12-19 |
| ADR-027 | Realtime over Private Broadcast Channels, Ids Only | Accepted | 2026-12-19 |
| ADR-028 | Media on Cloudflare R2 with Presigned URLs | Accepted | 2026-12-19 |
| ADR-029 | Quizmaster Means Discord Rights to Manage the Server or Its Channels and Roles | Accepted | 2026-12-19 |
| ADR-030 | Web Security Baseline: CSP, Safe Links, Allow-Listed Embeds, No Mentions | Accepted | 2026-12-19 |
| ADR-031 | Database Privilege Baseline and Quiz-Scoped Foreign Keys | Accepted | 2026-12-19 |
| ADR-032 | Scores Locked After Final Publish; Explicit Unpublish | Accepted | 2026-12-19 |
| ADR-033 | Operator Allow-List of Discord Servers in v1 | Accepted | 2026-12-19 |
| ADR-034 | Non-Commercial Hosting on Free Tiers | Accepted | 2026-12-19 |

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
Use Supabase: Postgres, Auth (Discord provider) and Realtime (round release, teammate saves,
present mode). Media files are on Cloudflare R2 instead of Supabase Storage (ADR-028). Every table has RLS enabled. Policies use helper SQL functions
(`is_quizmaster(guild_id)`, `is_team_member(team_id)`). The browser talks to Supabase directly with
the user's JWT for reads and simple writes. Anything that needs Discord or the service role runs in
server route handlers.
### Rationale
- Pros: one free service covers four needs; RLS means a bug in UI code cannot leak another team's
  answers, because the database refuses; schema lives as SQL migrations in git.
- Cons: RLS policies are code that needs its own tests (ADR-012); vendor features (Realtime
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
Supabase Auth with the Discord provider only. Supabase always requests `identify email`; the app adds `guilds`.
### Rationale
- Pros: no passwords or e-mail delivery to run; the Discord id comes with the login; one click for users.
- Cons: users without Discord cannot use the app (acceptable: the product is for Discord servers).
- Alternatives: e-mail magic link (free-tier e-mail cap, needs SMTP); passkeys (more own code).
### Consequences
- Permissions are checked with the bot token, not the user's OAuth token: Supabase does not refresh
  provider tokens (see SPECS §4).
- Supabase stores the user's e-mail in `auth.users` (its Discord provider hardcodes the `email` scope).
  The app never reads, shows, exports or sends to it. Notifications go out as bot DMs (ADR-016).
- The Discord id used for authorization comes from `auth.identities`, never from user metadata (ADR-021).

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
- Two privileged intents must be enabled in the Discord developer portal: *Server Members* (member
  lists and search) and *Message Content* (reading attachments and links of posts in Discord rounds and
  the zip export; it applies to REST reads too). *Presence* is not needed. Discord requires
  verification only beyond 100 servers.
- Separate Discord applications for test (staging + local) and prod, each with its own bot token.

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
owner or a member with Discord rights to manage the server, or its channels and roles (ADR-029).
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
stores the role id in `discord_objects` (ADR-023). Changes made by hand in Discord are not synced back. The app is the
source of truth and overwrites on the next edit.
### Rationale
- Pros: everything happens in one place (the app); role cleanup after the quiz is one action.
- Cons: the bot's role must be above the team roles (Discord's role hierarchy). The UI checks this and
  explains how to fix it.
- Alternatives: the QM manages roles in Discord and maps them in the app (more manual steps).

---
## ADR-008: One Shared Answer Sheet per Team and Round; Autosaved Draft, Last Submit Wins
- Status: Accepted
- Date: 2026-12-17 (revised 2026-12-19)
### Context
Any team member may submit. Teams may edit until the round closes. Only the latest submission time
counts for the first bonus. Teammates see each other's work live, which invites autosave.
### Decision
One `answer_sheets` row per (round, team) with two parts:
- `draft`: autosaved, synced to teammates, versioned (`draft_version`). Never touches `submitted_at`.
- `submitted`: a copy of the draft made by **Submit**, with `submitted_at = now()` (database time).
  Submitting again replaces it. No history is kept.

Save, Submit and Close are RPCs that lock the round row, so a save can never land after the
first-bonus ranking.
### Rationale
- Pros: typing never costs the first bonus; server time prevents clients from faking being first;
  the lock makes "closed" mean closed.
- Cons: two copies of the answers per sheet (small); the UI must make "draft vs submitted" obvious.
- Alternatives: every save submits (autosave would move the timestamp); append-only submissions
  (history nobody asked for); captain-only submit (rejected).

---
## ADR-009: Scoring as a Ledger of Typed Score Entries
- Status: Accepted
- Date: 2026-12-17 (revised 2026-12-19)
### Context
Points can be any number, also negative or above the max. Correct-answer points, funny points,
first-bonus points and extra awards must be told apart. Marking is a grid of cells the owner edits.
### Decision
Scores are rows in `score_entries` with `kind ∈ {correct, funny, first, adjustment, extra}` and
`numeric` points. Rows are edited in place, with natural keys so that a cell is one row:
`correct`/`funny` unique per (question, team, part, kind); `first` unique per (round, team);
`adjustment` and `extra` are free rows. Owner-only comments are in a separate `score_comments` table.
Totals are sums.
### Rationale
- Pros: any rule the owner makes up fits; the scoreboard split is a `GROUP BY kind`; a double click or
  retry can never count twice; comments cannot leak through a view or a column grant mistake.
- Cons: no constraint can stop a typo of 100 instead of 1 (the UI highlights values above the max).

---
## ADR-010: Two Supabase Projects: Staging Tracks main, and Production
- Status: Accepted
- Date: 2026-12-17 (revised 2026-12-19)
### Context
Supabase's free tier allows two projects. Supabase branching is a paid feature.
### Decision
Two Supabase projects in eu-west-1: "Quizcord dev" (staging, ref `soryumvqoazvzbklasno`) and
"Quizcord" (prod, ref `chazrvqduwmvsecfwnym`). Staging holds exactly what is on `main`: it is migrated
and deployed on every merge, before prod. Pull requests never touch it; they run against the local CLI
stack in CI. Each has its own Vercel project with a fixed address: `quizcord-staging` and `quizcord`
on `vercel.app` (no custom domain in v1). Staging uses the test Discord application and a test server.
There are no per-PR preview deployments: their addresses change every time, so Discord login cannot
work there, and they would run PR code with staging secrets.
### Rationale
- Pros: migrations reach a hosted database before prod; staging never holds migrations from
  abandoned or parallel PRs, so its history stays the same as prod's.
- Cons: a PR's migration first runs on a hosted database after merge; two sets of secrets; staging
  also pauses when idle. Its daily cron touches the database to keep it active; if it is paused
  anyway, CI fails with a link to the dashboard, where it can only be restored by hand.
### Consequences
- Hosted Auth and API settings are kept in `supabase/config.jsonc` with one `remotes` block per
  project (site URL, redirect URLs, Discord credentials through `env()`). `config push` is run by hand
  after `config diff`; CI only runs `config diff --exit-code` and fails on drift.

---
## ADR-011: CI/CD with GitHub Actions; Migrate Before Deploy
- Status: Accepted
- Date: 2026-12-17
### Context
Every push to `main` should update production automatically.
### Decision
- **Pull request (`ci.yml`):** install → format → lint → typecheck → unit tests → start a local
  Supabase stack → apply migrations → database tests → Playwright e2e. No secrets, no deploys.
- **Push to `main` (`deploy.yml`, separate from CI):** after the checks pass, in one chain of jobs:
  staging paused-check + `config diff` → `supabase db push` to staging → staging deploy → smoke check
  → prod paused-check + `config diff` → `db push` to prod → prod deploy → registering slash commands.
  The workflow has its own concurrency group that is **never cancelled**, so a second merge waits
  instead of stopping a deploy halfway through a migration.
- Deploys use the Vercel CLI (`vercel pull`, `vercel build --prod`, `vercel deploy --prebuilt --prod`);
  Vercel's Git integration is not connected. Prod deploys run automatically once staging passes.
- Migrations follow **expand → migrate → contract**: a migration must work with the code that is
  still running (add a column first, ship code using it, drop the old column in a later release).
### Rationale
- Pros: the database is never behind the code that needs it; one pipeline does everything in a known order.
- Cons: deploys from Actions instead of Vercel's own Git integration (slightly more setup).
- Alternatives: Vercel Git auto-deploy plus a separate migration job (they race, and new code can
  hit an old schema).
### Consequences
- GitHub Environments `staging` and `production`, both limited to `main`, hold only what deploys
  need: a Supabase access token scoped to that one project, its database password, `VERCEL_TOKEN`, the
  Vercel project id and the Discord token for registering commands. Runtime secrets (service-role key,
  bot token, R2 keys, `CRON_SECRET`) live in each Vercel project's environment variables, not in
  GitHub. Pull requests from forks and Dependabot get no secrets, so nothing on a PR may need one.
- Never use `pull_request_target`: the repo is public, and that trigger runs fork code with the base
  repo's secrets. Workflows from outside contributors need approval before they run.
- `main` is protected by a ruleset: changes through a PR, the CI `check` job must pass, no force-push,
  no deletion.
- A bad migration is fixed forward with a new migration; there are no down-migrations.
- **Rollback:** Vercel Hobby can only roll back to the previous deployment, and after a rollback new
  deploys do not go live until promoted (`vercel promote`). Because the old code must still work on
  the new schema, a column is dropped (contract) at least one release after the code stopped using it.

---
## ADR-012: Test Strategy: Unit, Database (RLS), End-to-End
- Status: Accepted
- Date: 2026-12-17
### Decision
- **Unit (Vitest):** `packages/core` (scoring, first-bonus ranking, validation) and `packages/discord`
  (against recorded HTTP responses, incl. 429 handling).
- **Database (pgTAP via `supabase test db`):** every RLS policy, tested as each actor (owner, other QM,
  member of team A, member of team B, signed-out user). Also: every view as team B (`security_invoker`),
  the `realtime.messages` policies, each row of the score visibility table, a user who rewrites their
  own metadata and gains nothing, and one concurrency test (a save racing a close).
- **Media access:** route-handler tests for presigned URL checks (unreleased question media, other
  teams' answer images).
- **Discord smoke script:** setup + permission matrix against a real test guild, run by hand before
  releases that touch Discord, because recorded responses cannot test Discord's permission rules.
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
Rounds are closed by the QM only. Background work runs once a day through Vercel Cron (the Hobby
plan allows daily jobs): retention purge and notices, quiz deletions, auto-finish, orphan and bot
checks, the Discord job queue and cleanup, in that order and in small batches (SPECS §11.5). It calls a
route handler that checks `CRON_SECRET` in constant time.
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
Free storage is limited, and answers are personal data that should not be kept forever.
Quizmasters want to keep their quiz data.
### Decision
- Answer sheets and answer images are deleted 30 days after the quiz finishes, exported or not.
  Quizzes, questions and scores are kept.
- The quiz owner gets bot DMs on days 2, 10, 20 and 29 until the quiz is exported.
- The export zip is built in the browser by streaming files from presigned R2 URLs (ADR-028) and a
  Discord-proxy route.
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
## ADR-018: Extra Awards in the Same Ledger; Person Points Follow the Person Until Final Publish
- Status: Accepted
- Date: 2026-12-19 (revised 2026-12-19)
### Context
Quizzes have awards outside the rounds ("Best dressed", "Funniest team"). Winners can be teams or
single people, mixed, across teams. Their points count toward team totals.
### Decision
`extra_awards` holds the categories. Each winner is a `score_entries` row of kind `extra` with
`extra_award_id` and exactly one of `team_id`, `user_id` (person) or `guest_name` (typed name, no
team). Until the final publish, person points count for the person's **current** team. At final
publish, `frozen_team_id` records that team and published results never change again.
### Rationale
- Pros: one ledger; points follow the person during the quiz, as the owner expects; final results
  are stable against later team edits and account deletion.
- Cons: moving a person before final publish changes two team totals; the owner corrects with
  `adjustment` entries if that is not wanted. Guest names never count for a team.
- Alternatives: store the team at award time (points stay behind when someone moves); always follow
  the person (published results could change after the quiz).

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
## ADR-020: One Quizmaster per Quiz in v1, with Ownership Transfer
- Status: Accepted
- Date: 2026-12-19 (revised 2026-12-19)
### Context
Several quizmasters editing questions, marking and awards at the same time would need conflict
handling everywhere. But a quiz must not be stuck if its only quizmaster disappears.
### Decision
Only the quiz owner (`quizzes.owner_id`, while still a QM of the guild) can edit and run a quiz.
`owner_id` is separate from `created_by`. The guild owner or a *Manage Server* member can transfer
ownership to another QM. Multiple QMs per quiz is a possible future addition (SPECS §16).
### Rationale
- Pros: no edit races between quizmasters; simple policies (`is_quiz_owner`); one DM recipient;
  an orphaned quiz can always be recovered.
- Cons: no help with marking on a big night; a *Manage Server* member who also plays can reach the
  quiz through a transfer. That is allowed after a logged spoiler warning, not blocked.
### Rules
- The owner can never be a participant of their own quiz.
- Every transfer moves the owner's Discord overwrites, is written to the append-only `quiz_audit`,
  and DMs the previous owner.
- An orphaned quiz (owner no longer QM) shows admins a banner, DMs the guild owner once and removes
  the former owner's Discord overwrites.
- Taking over a running quiz from an active owner needs a second confirm naming that owner.
### Consequences
- Co-hosts later need optimistic version checks on the tables they edit. Those columns are added
  when co-hosts are built, not now.

---
## ADR-021: Trusted Discord Identity and Identifier Conventions
- Status: Accepted
- Date: 2026-12-19
### Context
Every permission check ends in "which Discord user is this?". Supabase lets users edit their own
`user_metadata`, which also appears in the JWT. Discord ids are 64-bit numbers, larger than a
JavaScript `number` can hold exactly.
### Decision
- The Discord id comes only from `auth.identities.provider_id`, copied into `profiles.discord_user_id`
  by a `SECURITY DEFINER` trigger. Users cannot update that column. Policies never read `user_metadata`.
- App tables reference people by `profiles.id` (uuid). Discord ids are `text` in SQL and a branded
  `Snowflake` string type in TypeScript, validated by zod, never parsed to a number.
### Rationale
- Pros: closes an impersonation hole (setting someone else's id in your own metadata); one key type
  per purpose; no silent id corruption.
- Cons: a join through `profiles` where a Discord id is needed.
### Consequences
- A pgTAP test rewrites a user's metadata to another user's Discord id and checks nothing changes.
- Supabase links a new login to an existing user with the same verified e-mail. A trigger on
  `auth.identities` refuses a second `discord` identity on an existing user and any non-Discord
  identity, and e-mail, phone and anonymous sign-in are turned off, so a recycled or shared e-mail
  address, or a pre-registered password account, can never sign one person in as another. A CI job
  checks the hosted Auth settings through the Management API. Tested.
- The `@supabase/ssr` session cookie is readable by scripts (library default, needed by the browser
  client), so the CSP is the main defence against session theft. The server strips Discord provider
  tokens from the session before storing it.

---
## ADR-022: Membership Cache Is a Security Check with a TTL and a Grace Window
- Status: Accepted
- Date: 2026-12-19
### Context
RLS cannot call Discord, so policies read cached QM and membership results. Without a defined
expiry, lost rights would last forever; with a strict one, a Discord outage would lock the owner out
during a live quiz.
### Decision
Only server code writes `guild_members`. Policies accept rows younger than 10 minutes; open owner
views refresh every 5 minutes. If a refresh fails because Discord answered 5xx or 429,
`refresh_failed_at` is recorded and the last answer stays valid for 6 hours, but only for the owner
of a `running` quiz and only when that failure is newer than the last success. A refusal by the app's
own rate limiter never counts, and owners of running quizzes are exempt from the per-guild limit.
A successful refresh that removes rights ends access at once.
### Rationale
- Pros: lost rights end within minutes; a live quiz survives a Discord hiccup.
- Cons: every page load may cost a Discord call (cached for 10 minutes per user and guild).

---
## ADR-023: Discord Sync: Database First, Reconciling Reruns, Resumable Steps
- Status: Accepted
- Date: 2026-12-19
### Context
Every Discord action is a write to a second system with no shared transaction. Timeouts, rate
limits, manual changes in Discord and a kicked bot all leave the two out of step.
### Decision
- One sync module in `packages/discord`, built before any feature that writes to Discord.
- The database change happens first; Discord follows. Created Discord objects are rows in
  `discord_objects` (unique per kind and local id), with the id saved right after each call.
- Reruns reconcile: fetch by stored id, recreate on 404, create when no id. Only sync code writes
  `discord_objects`, and every channel call first checks that the channel is in the quiz's guild,
  because channel URLs carry no guild and the bot is in many.
- Each quiz channel has a member overwrite for the bot's user id as well as its role, so access
  survives removing and re-adding the bot. Messages use `nonce` +
  `enforce_nonce` against duplicate posts.
- Bulk work (setup, release, posting) is a list of short steps driven by the browser, with progress
  and Retry. Work no browser drives goes into a `discord_jobs` queue, worked by the daily job and any
  open owner page. Channel jobs reconcile overwrites against the desired state (bot, current owner,
  matrix) instead of applying one-off fixes.
- Steps and jobs are claimed with a lease, so two tabs never run the same one. Created roles and
  channels carry a fixed marker, and a step adopts an existing match before creating, so a crash
  between Discord's answer and saving the id does not create duplicates.
- A global and per-guild budget for failed Discord requests keeps one broken or hostile server from
  getting the bot blocked everywhere. Failures are visible as "Discord not in sync", never silent.
### Rationale
- Pros: one pattern for every epic; retries are safe; each request stays far below function limits.
- Cons: more rows and states than "just call Discord"; Discord and web can differ until Retry.
- Alternatives: transactional outbox with a worker (needs an always-on process, ADR-004).

---
## ADR-024: State Changes and Answer Writes Only Through RPCs
- Status: Accepted
- Date: 2026-12-19
### Context
If the browser could update `status` columns directly under RLS, any transition would be possible
(e.g. an open round back to draft). Saves racing a close would break the first bonus.
### Decision
`authenticated` has no UPDATE right on status and lifecycle columns, or on answer sheets. Changes go
through `SECURITY DEFINER` RPCs that check an allowed-transition table (defined and unit-tested in
`packages/core`, mirrored in SQL) and take row locks where order matters (round close vs save).
### Rationale
- Pros: impossible transitions are impossible; one place to emit Realtime events and Discord steps.
- Cons: more SQL functions to write and test than plain table updates.

---
## ADR-025: Deleting People: Anonymise, Explicit ON DELETE, Purge Personal Answers
- Status: Accepted
- Date: 2026-12-19
### Context
`ON DELETE` rules are fixed when each table is created, long before the deletion feature is built.
Deleting a participant must not change published scores.
### Decision
- Account deletion deletes the Supabase auth user (e-mail, identities) and anonymises the profile
  ("Deleted user") instead of cascading; `profiles` has no FK to `auth.users`. Signup answers are deleted. Every FK gets an explicit `ON DELETE` rule in the migration that creates it.
- An owner transfers their quizzes before deleting their account; otherwise the guild owner can.
- Signup answers (incl. preferred teammates) are purged with the answer sheets, 30 days after the
  quiz finishes.
- The owner can delete a quiz entirely (rows incl. audit, R2 objects, Discord objects). Quizzes of
  guilds that removed the bot are deleted after 90 days. Audit details hold ids, never names.
- A guild that removes the bot is marked when a Discord call says so; its web data stays.
### Rationale
- Pros: published results never change; the deletion feature is a small task later, not a migration.
- Cons: anonymised rows remain (they hold no personal data).

---
## ADR-026: One Participant Role per Quiz; Fixed Permission Matrix; 50-Channel Limit
- Status: Accepted
- Date: 2026-12-19
### Context
Opening a round per team role means one Discord call per team, which can fail halfway. A Discord
category holds at most 50 channels. Hidden channels must still be visible to the bot.
### Decision
- Each quiz has one participant role (name and colour set by the owner), given to confirmed
  participants. Round and custom channels are opened for that role; team roles are for team voice
  channels and colours.
- Every quiz channel denies `@everyone` *View* and explicitly allows the bot's own role and the owner.
  The full matrix is in SPECS §7.4.
- One category per quiz. Setup refuses when round + team voice + custom channels exceed 50, with a
  message naming the three counts.
### Rationale
- Pros: release is one call; the bot can always see its own channels; the limit is explained up front.
- Cons: one more role per quiz in the server; very large quizzes must use fewer channels.

---
## ADR-027: Realtime over Private Broadcast Channels, Ids Only
- Status: Accepted
- Date: 2026-12-19
### Context
A public Broadcast channel can be sent to by anyone with the public key who knows the topic, so a
team could push a fake slide. Postgres Changes re-checks RLS per subscriber and does not filter deletes.
### Decision
Private Broadcast channels only, authorized by policies on `realtime.messages`. Topics per quiz, per
team and for the presenter (SPECS §10). Only the server and the owner send. Payloads carry ids and
versions; clients refetch through RLS.
### Rationale
- Pros: nobody can fake events; a message can never leak data; one channel model to test.
- Cons: a refetch after each event (cheap at this scale).

---
## ADR-028: Media on Cloudflare R2 with Presigned URLs
- Status: Accepted
- Date: 2026-12-19
### Context
Supabase Free includes little download traffic. One quiz night with many participants loading the
question media can use a month's allowance. Cloudflare R2 charges nothing for downloads and has a
10 GB free tier.
### Decision
All uploaded media goes to one private R2 bucket (supersedes the Storage part of ADR-002). Keys are
prefixed by quiz (`quiz/{id}/question/…`, `quiz/{id}/answer/…`). Route handlers check access with the
same SQL helpers as RLS and hand out short-lived presigned GET/PUT URLs. Objects are immutable and
cached long. `media_objects` tracks size per quiz; a quiz holds at most 100 MB of question media.
Uploads are verified after the PUT (real size and file signature) before they count as `ok`;
unverified objects are deleted. Access to an object is checked against its own `media_objects` row,
never against what refers to it. Download URLs are on R2's endpoint, never the app's domain.
### Rationale
- Pros: download traffic costs nothing; 10 GB instead of 1 GB; the quiz prefix makes duplicate, export
  and purge simple.
- Cons: one more account and set of secrets; access rules live in route handlers instead of Storage
  policies, so they need their own tests (ADR-012); R2 needs a CORS rule for browser uploads.
- Two buckets, staging and prod, in Cloudflare's **EU jurisdiction** (fixed at creation), so files
  stay in the EU like the database. The endpoint is `*.eu.r2.cloudflarestorage.com`. Storage location
  does not limit who can use the app: participants and quizmasters anywhere can upload and view.
- Each Vercel project gets an R2 token scoped to its own bucket.
- CORS: exact origins (the environment's own address, plus `http://localhost:3000` on staging only),
  methods `PUT` and `GET`, allowed header `content-type`, exposed header `ETag`.
- A lifecycle rule deletes objects under `pending/` after 1 day, in case the daily cleanup misses them.
### Follow-ups
- If enabling R2 asks for a payment method, add one and set a billing notification; the 80 % upload
  switch (ADR-033) stays the hard stop.

---
## ADR-029: Quizmaster Means Discord Rights to Manage the Server or Its Channels and Roles
- Status: Accepted
- Date: 2026-12-19
### Context
Through the app, a quizmaster makes the bot create channels and roles. A configurable "QM role"
would let people without those rights in Discord do so, and a holder of that role could even add
`@everyone` to the list and make the whole server quizmasters.
### Decision
A quizmaster is the guild owner or a member whose guild-level permissions include *Administrator*,
*Manage Server*, or both *Manage Channels* and *Manage Roles*, and is not in a Discord timeout.
There is no configurable QM role and no `guild_settings` table. In v1 the guild must also be approved
by an operator (ADR-033).
### Rationale
- Pros: the app never gives anyone more Discord power than they already have; nothing to configure;
  removes a privilege-escalation path.
- Cons: servers that want a separate quiz team must give those people channel and role rights in Discord.

---
## ADR-030: Web Security Baseline: CSP, Safe Links, Allow-Listed Embeds, No Mentions
- Status: Accepted
- Date: 2026-12-19
### Context
The owner's browser shows content written by players: Discord posts, signup answers, team names,
nicknames. One unsafe link or embed would run a player's script with the owner's session.
### Decision
- A strict Content-Security-Policy (no inline scripts; frames only from YouTube/Vimeo; media only
  from the app, R2 and Discord's CDN).
- Links: parsed with `new URL()`, `https:` only, `rel="noopener noreferrer"`. Video embeds from an id
  parsed out of an allow-listed host. Markdown without raw HTML. Names and answers as plain text.
- Bot messages never mention anyone (`allowed_mentions: {parse: []}`); roles get no permissions and
  are not mentionable.
### Rationale
- Pros: closes the main cross-site scripting and ping-spam paths at once.
- Cons: some embeds (other video sites) are not supported until added to the allow-list.

---
## ADR-031: Database Privilege Baseline and Quiz-Scoped Foreign Keys
- Status: Accepted
- Date: 2026-12-19
### Context
Postgres lets everyone execute new functions by default, and Supabase grants table-level rights to
the API roles. Many child tables copy `quiz_id`, which RLS trusts.
### Decision
- Revoke EXECUTE on functions from `PUBLIC`/`anon` by default; grant per RPC. Internal functions live
  in a `private` schema the API does not expose. `SECURITY DEFINER` functions set `search_path = ''`
  and take the caller only from `auth.uid()`.
- Revoke table-level INSERT/UPDATE; grant UPDATE per column where the browser writes directly.
  `profiles` is written only by the identity trigger; manual identity linking is off.
- Composite foreign keys tie every copied `quiz_id` to its parent (e.g. `(team_id, quiz_id) →
  teams(id, quiz_id)`); parent columns cannot change after insert; UPDATE policies have `WITH CHECK`.
- A pgTAP test lists every exposed function and who can execute it.
### Rationale
- Pros: an RLS mistake in one table cannot be used to write into another quiz; server-only functions
  cannot be called from the browser.
- Cons: more grants to maintain in each migration (checked by the test).

---
## ADR-032: Scores Locked After Final Publish; Explicit Unpublish
- Status: Accepted
- Date: 2026-12-19
### Context
"Published results never change" (ADR-018) and "marking can go on in any state" contradicted each
other.
### Decision
After `final_published_at` is set, every score write is refused: marking, awards, first bonus, and
team changes that affect totals. "Unpublish to correct" clears `final_published_at` (keeping
`frozen_team_id`), is logged in `quiz_audit`, and the owner publishes again; republishing refreshes
`frozen_team_id` only for people still in a team. A finished quiz can still be marked and published. Reopening a round after an
answer reveal is allowed with a logged warning; never after the final publish.
### Rationale
- Pros: final results are stable unless the owner deliberately unpublishes; every change is traceable.
- Cons: one extra step for late corrections.

---
## ADR-033: Operator Allow-List of Discord Servers in v1
- Status: Accepted
- Date: 2026-12-19
### Context
Anyone can create a Discord server, add the bot and become its quizmaster. The free tiers (R2,
database, Discord's failure budget) are shared by every server, so one abuser could use them up.
### Decision
quizcord works only in servers an operator has approved. Operators are Discord users in `operators`;
the first is bootstrapped from the `OPERATOR_DISCORD_IDS` environment variable, and operators add or
remove others on `/operator`. That page lists servers waiting for approval and allows approving,
blocking and pre-approving by id. Unapproved or blocked servers see "Waiting for approval", have no
quizmasters, and the bot does nothing there. A global switch stops uploads past 80 % of R2's free tier.
### Rationale
- Pros: abuse needs the operator's approval first; per-server caps are not needed; easy to open up
  later by auto-approving.
- Cons: new communities wait for a manual approval; the operator page is one more screen to secure
  (operator check in RLS and route handlers, tested).
- Alternatives: open with per-server caps (more limits to build and tune); open without caps.

---
## ADR-034: Non-Commercial Hosting on Free Tiers
- Status: Accepted
- Date: 2026-12-19
### Context
Vercel's Hobby plan is for personal, non-commercial use only. The other free tiers have their own terms.
### Decision
quizcord v1 has no donations, ads or paid features.
### Consequences
- Any later plan to take money must include moving off Vercel Hobby (or onto a paid plan) first.
