# quizcord - Implementation Tasks

> **Status:** Design
> **Last Updated:** 2026-12-19
> **Reference:** [Specification](SPECS.md), [ADRs](ADR.md)

Each epic gets a design + plan in `plans/` when work on it starts, and a GitHub issue once the repo is public.

| # | Epic | Depends on | Outcome |
|---|------|------------|---------|
| 0 | Foundation | – | pnpm + Turborepo skeleton, lint/typecheck/Vitest, i18n setup, CI on PRs, Supabase CLI local stack |
| 1 | Hosting & deploy | 0 | Supabase staging + prod, Vercel project, Discord apps (test + prod) with privileged intents, deploy-on-main pipeline (ADR-011) |
| 2 | Auth & guilds | 1 | Discord sign-in, profiles, "Add to Discord", guild settings, quizmaster check + cache, RLS helpers with pgTAP tests |
| 3 | Quiz builder | 2 | Quizzes, rounds (submission mode, posting rights, first bonus), questions (text, multi-part, multiple choice; image/audio upload, video links), answers, duplicate quiz |
| 4 | Signup | 2 | Signup form (text, long text, single/multi choice), membership check, teammate picker + free text, capacity + waitlist |
| 5 | Teams & roles | 4 | Teams from signups, Discord role create/rename/recolour/assign, team voice channels, cleanup |
| 6 | Discord quiz setup | 3, 5 | Category, hidden round channels, custom channels, permission overwrites, `live`/`prepost` posting, release = visibility |
| 7 | Running a round | 6 | Release all / next question, web answer sheet (per question, free text, pasted images), versioned saves, close |
| 8 | Discord-submitted rounds | 7 | Live view of round channel posts grouped by team, filtered by allowed kinds |
| 9 | Marking & scoring | 7 | Marking view, score ledger with QM-only comments, first bonus, score settings, per-round and final publish |
| 9b | Extra awards | 9 | Award categories, team/person/guest entities with type-to-search (username, nickname), points, publish per score settings, scoreboard columns |
| 10 | Slideshow | 3, 9, 9b | Slides, keyboard navigation, reveal answer with missing-submission warning, live reveal on the web, award reveal animation + fanfare, final scoreboard, follow-presenter |
| 11 | Export & retention | 9 | Browser-built zip incl. Discord posts, daily Vercel Cron: 30-day purge + DM notices on days 2/10/20/29, storage usage |
| 12 | Polish | 10, 11 | Slash commands, data deletion for participants, README with screenshots |

## Phase 0 checklist
- [ ] Create GitHub repo `hiljor/quizcord`
- [ ] Monorepo skeleton (`apps/web`, `packages/core`, `packages/discord`, `packages/db`, `supabase/`)
- [ ] CI workflow: lint, typecheck, unit tests
- [ ] Branch protection on `main`: PR + green checks
