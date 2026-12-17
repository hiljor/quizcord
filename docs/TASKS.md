# quizcord - Implementation Tasks

> **Status:** Design
> **Last Updated:** 2026-12-17
> **Reference:** [Specification](SPECS.md), [ADRs](ADR.md)

Each epic gets a design + plan in `plans/` when work on it starts, and a GitHub issue once the repo is public.

| # | Epic | Depends on | Outcome |
|---|------|------------|---------|
| 0 | Foundation | – | pnpm + Turborepo skeleton, lint/typecheck/Vitest, CI on PRs, Supabase CLI local stack |
| 1 | Hosting & deploy | 0 | Supabase staging + prod, Vercel project, Discord apps (test + prod), deploy-on-main pipeline (ADR-011) |
| 2 | Auth & guilds | 1 | Discord sign-in, profiles, "Add to Discord", guild settings, quizmaster check + cache, RLS helpers with pgTAP tests |
| 3 | Quiz builder | 2 | Quizzes, rounds, questions, image upload, correct answers (QM-only) |
| 4 | Signup | 2 | Signup form with custom fields, membership check, teammate picker + free text |
| 5 | Teams & roles | 4 | Teams from signups, Discord role create/rename/recolour/assign, optional team channels, cleanup |
| 6 | Running a round | 3, 5 | Release → web (Realtime) + Discord posts; answer sheet (per-question / free text / pasted images); versioned saves; close |
| 7 | Marking & scoring | 6 | Marking view, awards ledger, first bonus, publish, scoreboard |
| 8 | Present mode | 3 | Slides, keyboard navigation, follow-presenter broadcast |
| 9 | Polish | 7, 8 | Slash commands, scoreboard post to Discord, data deletion, README with screenshots |

## Phase 0 checklist
- [ ] Create GitHub repo `hiljor/quizcord`
- [ ] Monorepo skeleton (`apps/web`, `packages/core`, `packages/discord`, `packages/db`, `supabase/`)
- [ ] CI workflow: lint, typecheck, unit tests
- [ ] Branch protection on `main`: PR + green checks
