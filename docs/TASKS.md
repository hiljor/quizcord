# quizcord - Implementation Tasks

> **Status:** Design
> **Last Updated:** 2026-12-19 (design review)
> **Reference:** [Specification](SPECS.md), [ADRs](ADR.md)

Each epic gets a design + plan in `plans/` when work on it starts, and a GitHub issue once the repo is public.

Foundations that are expensive to retrofit (review 2026-12-19) come first: epics 0–2 and 4a exist
before any feature that depends on them.

| # | Epic | Depends on | Outcome |
|---|------|------------|---------|
| 0 | Foundation | – | pnpm + Turborepo skeleton, lint/typecheck/Vitest, `next-intl`, CI on PRs (no `pull_request_target`), Supabase CLI local stack, `Snowflake` type + zod schemas in `packages/core` (ADR-021), security headers + CSP and safe link/embed/markdown helpers (ADR-030) |
| 1 | Hosting & deploy | 0 | Supabase staging + prod (done) with `remotes` config blocks + `config diff` drift check, Vercel projects `quizcord-staging` + `quizcord` (Git integration off), R2 buckets staging + prod in EU (+ CORS, lifecycle, scoped tokens, billing check), Discord apps test + prod (Server Members + Message Content), GitHub Environments with project-scoped tokens, `deploy.yml` (never cancelled: staging migrate → deploy → smoke → prod), daily cron touching the DB, branch ruleset on `main`, fork-workflow approval, rollback runbook (ADR-010/011/028/034) |
| 2 | Auth, guilds & data rules | 1 | Discord sign-in only (other providers off + refused by trigger, server-side code exchange, provider tokens stripped, Auth-settings CI check, exact redirect URLs, no-email message), operator bootstrap + `/operator` allow-list page (ADR-033), CSRF/Origin checks, trusted id trigger + one-Discord-identity trigger (ADR-021), profiles, "Add to Discord" with guild check, QM check from Discord permissions (ADR-029) + cache with TTL/grace/negative caching (ADR-022), privilege baseline + composite FKs + `private` schema (ADR-031), `rate_limits`, `quiz_audit`, RPC + transition-table pattern (ADR-024), FK/`ON DELETE` + anonymisation rules (ADR-025), private Realtime topics + policies (ADR-027), R2 presign + upload verification + access checks (ADR-028), pgTAP harness with per-actor tests |
| 3 | Quiz builder | 2 | Quizzes (owner + transfer with DM, orphan banner, spoiler warning), rounds (submission mode, posting rights, first bonus), questions (text, multi-part, multiple choice; image/audio to R2, video links), answers + owner notes + solution media, per-quiz media cap, duplicate quiz (any guild where the user is QM) |
| 4 | Signup | 2 | Signup form (text, long text, single/multi choice), membership check, teammate picker + free text, capacity + waitlist |
| 4a | Discord sync module | 2 | `discord_objects` (server-only writes), leases + markers against duplicates, `discord_jobs` queue + channel reconcile, global/per-guild failure budget, guild check before channel calls, bot user overwrites, reconciling reruns, nonce for messages, resumable browser-driven steps, sync status + Retry UI, rate-limit client (ADR-023) |
| 5 | Teams & roles | 4, 4a | Participant role, teams from signups, team roles create/rename/recolour/assign, team voice channels, team-move warning, repair roles, cleanup |
| 6 | Discord quiz setup | 3, 5 | Category, hidden round channels, custom channels, permission matrix + 50-channel check (ADR-026), `live`/`prepost` posting, release = one overwrite; manual smoke script against a test guild |
| 7 | Running a round | 6 | Release all / next question, answer sheet with autosaved draft + Submit (per question, free text, pasted images), save/submit/close RPCs with round lock + race test, close |
| 8 | Discord-submitted rounds | 7 | Live view of round channel posts grouped by team, filtered by allowed kinds |
| 9 | Marking & scoring | 7 | Marking grid (cells upserted, parts), `score_comments`, first bonus (regenerated on re-close), `can_see_scores()` + score settings, per-round and final publish (freeze person points), score lock + unpublish (ADR-032) |
| 9b | Extra awards | 9 | Award categories, team/person/guest entities with type-to-search (username, nickname), points, publish per score settings, scoreboard columns |
| 10 | Slideshow | 3, 9, 9b | Slides, keyboard navigation, reveal answer with missing-submission warning, live reveal on the web, award reveal animation + fanfare, final scoreboard, follow-presenter |
| 11 | Export, retention & deletion | 9 | Browser-built zip incl. Discord posts, delete quiz (tombstone first), daily job order + batches, weekly bot checks, orphan checks, 90-day cleanup of quizzes in servers that removed the bot, daily Vercel Cron: auto-finish after 7 days, 30-day purge (sheets, R2 answer objects, signup answers), DM notices on days 2/10/20/29 with catch-up, storage usage |
| 12 | Polish | 10, 11 | Slash commands, account deletion UI (rules already in place from epic 2), README with screenshots |

## Phase 0 checklist
- [x] Create GitHub repo `hiljor/quizcord`
- [x] Monorepo skeleton (`apps/web`, `packages/core`, `supabase/`; `packages/discord` and `packages/db` come with epics 2 and 4a)
- [x] CI workflow: format, lint, typecheck, unit tests, build
- [ ] Branch ruleset on `main`: PR + green `check` job, no force-push (epic 1)
