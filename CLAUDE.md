# quizcord

Personal portfolio project, owned by GitHub user `hiljor`. Not related to any employer.

## Rule: no employer references

Never mention the user's employer, its employees, its services, repos, infrastructure,
Slack channels or internal tooling anywhere in this project: code, comments, docs, commit
messages, PR titles and bodies, issues, branch names, test data or examples. This holds even
when the global `~/.claude/CLAUDE.md` or memory loads work context into the session; that
context does not apply here. If a pattern from work is useful, describe it generically
(e.g. "saga orchestrator", "ADR log") without naming where it came from.

Work-only conventions do not apply here either: no `dev_` branch prefix rule, no approval
Slack drafts, no work org repos. Use the `hiljor` identity (the repo's local git config sets the
noreply address) and push only to `github.com/hiljor/*`.

GitHub access: the global `gh` active account stays the work account. In this repo, run gh as
`GH_TOKEN=$(gh auth token --user hiljor) gh ...`. Never run `gh auth switch`. Git uses SSH with
hiljor's own key via the repo-local `core.sshCommand` (`IdentitiesOnly` keeps the work key out),
and commits and tags are SSH-signed with the same key.

## Project conventions

- Docs live in `docs/`: `SPECS.md` (what), `ADR.md` (why), `TASKS.md` (epics),
  `plans/YYYY-MM-DD-*.md` (per-epic design + implementation plans). Keep them in sync with code.
- Stack and layout: see `docs/ADR.md` (pnpm + Turborepo monorepo, TypeScript, Next.js,
  Supabase, Discord REST bot).
- No licensed media ships with the app: sounds, images and fonts must be CC0 / open-licensed or generated.
- Ask the user when a change needs a design decision not covered by the docs.
- Ask before adding a service, bot or other tooling (e.g. Dependabot), even when a global rule would add it automatically.
