# Specifications for quizcord

## 1. Overview

**quizcord** runs live team quizzes for Discord communities. A quizmaster builds a quiz in the
web app: rounds, questions, images and answers. People sign up with their Discord account, and
the quizmaster puts them in teams that get Discord roles. During the quiz, questions appear both in
configured Discord channels and on the website. The quizmaster can also present them as slides.
Teams submit answers per round on the website and the quizmaster marks them. The scoreboard
counts points for correct answers, funny answers and being first to submit.

Any Discord server can add the bot. Every quiz belongs to exactly one server (guild).

---
## 2. Terminology

| Term | Description |
|------|-------------|
| **Guild** | A Discord server that has added the quizcord bot. |
| **Quizmaster (QM)** | A user allowed to create and run quizzes for a guild (see §4). |
| **Quiz** | One quiz event: settings, signup form, rounds, teams, scores. |
| **Round** | An ordered group of questions. Answers are submitted per round. |
| **Question** | Prompt text, optional images, the correct answer (QM-only) and the max points for a correct answer (a guide, not a cap). |
| **Signup** | A participant's registration for a quiz: answers to the signup form + preferred teammates. |
| **Participant** | A signed-up user. |
| **Team** | A group of participants. Each team has a Discord role (name + colour) managed by the app. |
| **Answer sheet** | One team's shared answers for one round. Saving it again replaces it (last save wins). |
| **Submitted at** | Time of the *latest* save of an answer sheet. Earlier saves are not kept. |
| **Award** | A points entry for a team, of kind `correct`, `funny`, `first` or `adjustment`. Any value, also negative or above the question's max. |
| **First bonus** | Per-round bonus for the earliest `submitted_at` values. Default: one bonus, for the first team only. |
| **Release** | Making a round's questions visible to teams (web + Discord). |
| **Present mode** | Full-screen slide view of the quiz for the quizmaster to share (stream, projector). |

---
## 3. Users and authentication

- Sign-in is **Discord OAuth only**, through Supabase Auth's Discord provider (ADR-003). No passwords
  are stored.
- OAuth scopes: `identify` (user id, name, avatar) and `guilds` (the servers the user is in, for the
  server picker).
- A `profiles` row mirrors the Discord identity (`discord_user_id`, display name, avatar) and is
  updated on each login.
- Sessions are Supabase JWTs in HTTP-only cookies (via `@supabase/ssr`). Server code reads them; the
  browser never sees the service-role key or the bot token.

---
## 4. Authorization

The database is the security boundary. Every table has Postgres Row Level Security (RLS) (ADR-002).

| Actor | Can |
|-------|-----|
| Anyone signed in | Read open signup forms; sign up for a quiz in a guild they are a member of. |
| Quizmaster of a guild | Full control over that guild's quizzes, teams, roles and marking. |
| Team member | Read released questions of their quiz; read/write their own team's answer sheets while the round is open; read their team's awards once published. |
| Bot / server code | Uses the service role (bypasses RLS) **only** in server-side route handlers that do their own checks. |

**Who is a quizmaster:** the guild owner, members with the *Manage Server* permission, and members
with a QM role configured per guild (`guild_settings.quizmaster_role_ids`). The bot checks this with
`GET /guilds/{guild}/members/{user}` and the guild's roles. It does not use the user's OAuth token
(that token expires and Supabase does not refresh it). The result is cached in `guild_members`
for 10 minutes. RLS policies read that cache through a `is_quizmaster(guild_id)` SQL function.

---
## 5. Data model (Postgres, Supabase)

```
guilds            (id = discord guild id, name, icon, bot_installed_at)
guild_settings    (guild_id, quizmaster_role_ids text[], default_question_channel_id, team_category_id)
guild_members     (guild_id, user_id, is_quizmaster, checked_at)          -- cache, see §4
profiles          (id = auth.users.id, discord_user_id, display_name, avatar_url)

quizzes           (id, guild_id, title, description, status, starts_at,
                   question_channel_id, team_category_id, created_by)
signup_forms      (quiz_id, opens_at, closes_at, fields jsonb)            -- custom fields
signups           (id, quiz_id, user_id, answers jsonb,
                   preferred_teammate_ids text[], preferred_teammates_text, created_at)
teams             (id, quiz_id, name, color int, discord_role_id, discord_channel_id)
team_members      (team_id, user_id)

rounds            (id, quiz_id, position, title, status, released_at, closed_at,
                   first_bonus int[] default '{1}')                       -- points per rank, §8
questions         (id, round_id, position, prompt, image_paths text[], max_points numeric)
question_answers  (question_id, answer_text, notes)                        -- QM-only table

answer_sheets     (id, round_id, team_id, per_question jsonb, free_text, image_paths text[],
                   submitted_at, submitted_by, version int)               -- unique (round_id, team_id)
awards            (id, quiz_id, team_id, round_id, question_id null, kind, points numeric,
                   comment, created_by, created_at)
discord_messages  (id, quiz_id, round_id, question_id, channel_id, message_id) -- for edits/deletes
```

Notes:
- `question_answers` is its own table so that RLS can hide answers from teams without column-level tricks.
- Points are `numeric(6,2)` so half points work.
- Images go in Supabase Storage. Private buckets `question-images` and `answer-images` have
  RLS policies that mirror the table rules. Paths look like `{quiz_id}/{round_id}/{team_id}/{uuid}.webp`.

---
## 6. Quiz lifecycle

```
draft ──► signup_open ──► signup_closed ──► running ──► finished
                                   ▲              │
                                   └──── (QM can reopen signup before running)
```

Round states:

```
draft ──release──► open ──close──► closed ──publish──► marked
                    ▲                │
                    └──── reopen ────┘   (QM only, before marking)
```

- **release:** teams see the questions on the web. The bot posts them to Discord (§9).
- **close:** answer sheets are locked. First-bonus awards are computed (§8).
- **publish:** the round's awards become visible to teams and the scoreboard updates.

---
## 7. Flows

### 7.1 Server setup
1. A QM clicks "Add to Discord". The OAuth2 bot invite carries the permissions in §9.
2. The callback stores the guild. The QM picks the question channel and the team category in settings.

### 7.2 Signup
1. The QM opens signup and shares the signup link (web URL; it can also be posted by the bot).
2. The participant signs in with Discord. The server checks with the bot that they are a member of the guild.
3. The form shows the fixed fields (Discord identity, filled in automatically), preferred teammates
   (picker of guild members + free text) and the QM's custom fields.
4. A participant can edit or withdraw their signup until signup closes.

### 7.3 Teams and Discord roles
1. The QM creates teams, using the signups list and teammate preferences.
2. Creating a team creates a Discord role (`POST /guilds/{g}/roles`) with name and colour. Optionally
   it also creates a private text channel in the team category, visible to that role.
3. Adding or removing members calls `PUT/DELETE /guilds/{g}/members/{u}/roles/{r}`.
4. Renaming a team or changing its colour in the app calls `PATCH /guilds/{g}/roles/{r}`. This is
   possible from the app, as long as the bot's highest role is above the team roles in the
   server's role list. The UI warns when it is not.
5. When the quiz is finished, the QM can delete the team roles and channels with one action.

### 7.4 Running a round
1. The QM releases the round. Teams see its questions on the website (Supabase Realtime pushes the change).
2. The bot posts the questions to the question channel: one embed per question, images attached.
   The message ids are stored so the posts can be edited or deleted later.
3. Teams fill in the round's answer sheet in any mix of:
   - one input per question;
   - a single free-text field;
   - one or more images. Pasting with Ctrl/Cmd+V in the sheet uploads the clipboard image. Images are
     resized and converted to WebP in the browser before upload (max 2 MB after resizing).
4. **Submit** saves the whole sheet and sets `submitted_at = now()` (server time). Saving again replaces
   the sheet and moves `submitted_at` forward. That can cost the team its place for the first bonus;
   the UI says so before a re-submit.
5. Teammates working on the same sheet see each other's saves live. A save made from a stale
   `version` asks "a teammate saved in the meantime: overwrite / reload?" before overwriting.

### 7.5 Marking
1. After close, the QM sees all answer sheets per round, side by side with the correct answers.
2. For each team and question the QM enters `correct` points and optionally `funny` points
   (each with an optional comment). Any value is allowed. Round-level `adjustment` awards cover everything else.
3. The QM can edit or delete the computed `first` awards.
4. Publishing the round shows the awards to the teams.

### 7.6 Present mode
- Route `/q/{quizId}/present`: full screen, keyboard navigation (←/→, F for fullscreen).
- Slides are generated from the quiz: title, round intro, one slide per question (text + images),
  optional answer-reveal slides after marking, scoreboard.
- The current slide is broadcast on a Realtime channel. Team pages can follow along ("follow presenter").

---
## 8. Scoring

- Team total = sum of all its `awards.points`.
- **First bonus:** when a round closes, the open answer sheets are ordered by `submitted_at`
  ascending. The team at rank *i* gets `first_bonus[i]` as an award of kind `first`. The default
  `{1}` gives 1 point to the first team only. `{3,2,1}` covers the first three. `{}` turns it off.
  Ties on equal timestamps (microsecond precision) are broken by sheet id and logged.
- The scoreboard shows the total and the split into correct / funny / first / adjustment.

---
## 9. Discord integration

The app talks to Discord through **REST only**, with the bot token on the server. It does not open
a gateway connection (ADR-004). So there is no always-on process.

| Need | Endpoint |
|------|----------|
| QM check, membership check | `GET /guilds/{g}/members/{u}`, `GET /guilds/{g}/roles` |
| Teammate picker | `GET /guilds/{g}/members/search?query=` (needs the *Server Members* privileged intent) |
| Team roles | `POST/PATCH/DELETE /guilds/{g}/roles[/{r}]`, `PUT/DELETE /guilds/{g}/members/{u}/roles/{r}` |
| Team channels | `POST /guilds/{g}/channels` with permission overwrites |
| Questions | `POST/PATCH/DELETE /channels/{c}/messages[/{m}]` |
| Slash commands (later) | HTTP interactions endpoint `POST /api/discord/interactions`, Ed25519-verified |

Bot permissions: View Channels, Send Messages, Embed Links, Attach Files, Manage Roles, Manage Channels.

Rate limits: every call goes through one client. On HTTP 429 it waits for `retry_after` and retries.
It also reads the `X-RateLimit-*` headers per route bucket. A round of 10–20 questions is posted one
message at a time. That stays within the limits and well inside a serverless function's time limit.

---
## 10. Non-functional

| Concern | Target |
|---------|--------|
| Cost | 0 kr/month: Supabase Free, Vercel Hobby, GitHub Actions (public repo). See ADR-005 for the limits. |
| Scale | Tens of teams per quiz, a few quizzes a week. No horizontal scaling work. |
| Latency | Release → visible on the web in < 2 s (Realtime); Discord posts in < 10 s for 20 questions. |
| Privacy | Store only the Discord id, display name and avatar URL, plus signup answers. A participant can delete their data (deletes their signup and profile; team awards stay). |
| Security | RLS on every table; secrets only in server env; OAuth `state` checked; interactions signature checked. |
| Observability | Vercel function logs + Supabase logs; structured JSON logs with a request id. |

---
## 11. Open questions

- UI language: English only, or English + Norwegian?
- Custom signup fields: which field types (short text, long text, single choice, checkbox) are enough?
- Should teams see each other's answers after a round is published?
- Present mode: should answer slides be revealed per question or per round?
- Should the bot also post the scoreboard to Discord after each published round?
