# Specifications for quizcord

## 1. Overview

**quizcord** runs live team quizzes for Discord communities. A quizmaster builds a quiz in the
web app: rounds, questions, media and answers. People sign up with their Discord account, and the
quizmaster puts them in teams that get Discord roles. Each quiz is a Discord category with one
channel per round, where the bot posts the questions. Teams also see the questions on the website,
and the quizmaster can present the quiz as a slideshow. Teams submit their answers per round on
the website, or in Discord for rounds like an art round. The quizmaster marks the answers and
reveals the correct ones in the slideshow. Scores (correct, funny, first) are published per round
or at the end. Extra awards such as "Best dressed" give points to people or teams outside the rounds,
and are revealed with an animation in the slideshow. The bot also sets up voice channels per team and
custom channels (e.g. `#info`, `#costume-contest`) to help organise the evening.

Any Discord server can add the bot. Every quiz belongs to exactly one server (guild).

---
## 2. Terminology

| Term | Description |
|------|-------------|
| **Guild** | A Discord server that has added the quizcord bot. |
| **Quizmaster (QM)** | A user allowed to create and run quizzes for a guild (see §4). |
| **Quiz** | One quiz event: settings, signup form, rounds, teams, scores. In Discord: one category. |
| **Round** | An ordered group of questions. In Discord: one channel in the quiz category. |
| **Question** | Prompt, optional media, answer format, the correct answer (hidden until revealed) and max points (a guide, not a cap). |
| **Submission mode** | Per round: `web` (answer sheet on the website, default) or `discord` (teams post files/links in the round channel). |
| **Signup** | A participant's registration: form answers + preferred teammates. Status `confirmed` or `waitlisted`. |
| **Team** | A group of participants with a Discord role (name + colour) and a voice channel, managed by the app. |
| **Answer sheet** | One team's shared answers for one `web` round. Saving it again replaces it (last save wins). |
| **Submitted at** | Time of the *latest* save of an answer sheet. Earlier saves are not kept. |
| **Score entry** | A points row for a team: kind `correct`, `funny`, `first`, `adjustment` or `extra`. Any value: negative, decimal, above max. Optional QM-only comment. |
| **Extra award** | A quiz-level award category outside the rounds, e.g. "Best dressed", "Funniest team". Its winners are one or more entities. |
| **Entity** | An extra award winner: a team, a person (team member), or a typed-in guest name with no team. Several entities per award, mixed, from the same or different teams. |
| **Quiz owner** | The QM who created the quiz. In v1 only the owner can edit and run it (ADR-020). |
| **Team voice channel** | A Discord voice channel per team, created by the bot. |
| **Custom channel** | A text or voice channel the QM adds to the quiz category for organisation (e.g. `#info`). Not part of rounds, presenting or scoring. |
| **First bonus** | Per-round list of points by submission rank. Default `{1}` for `web` rounds; not available for `discord` rounds. |
| **Release** | Making a round's questions visible to teams (web + Discord). |
| **Reveal** | Showing a question's correct answer, from the slideshow, live to all teams. |
| **Score publish** | Making marked scores visible to teams, per round or once at the end (§8). |
| **Slideshow** | The present mode: full-screen slides of the quiz, run by the QM. |

---
## 3. Users and authentication

- Sign-in is **Discord OAuth only**, through Supabase Auth's Discord provider (ADR-003). No passwords
  or e-mail addresses are stored.
- OAuth scopes: `identify` (user id, name, avatar) and `guilds` (the servers the user is in, for the
  server picker).
- A `profiles` row mirrors the Discord identity (`discord_user_id`, display name, avatar) and is
  updated on each login.
- Sessions are Supabase JWTs in HTTP-only cookies (`@supabase/ssr`). The browser never sees the
  service-role key or the bot token.

---
## 4. Authorization

The database is the security boundary. Every table has Postgres Row Level Security (RLS) (ADR-002).

| Actor | Can |
|-------|-----|
| Anyone signed in | Read open signup forms; sign up for a quiz in a guild they are a member of. |
| Quizmaster of a guild | Create quizzes in that guild. |
| Quiz owner | Full control over their own quiz: teams, roles, channels, marking, awards, export. Must still be a QM of the guild. |
| Team member | Read released questions; read revealed answers; read/write their team's answer sheet while the round is open; read scores as the quiz's score settings allow (§8). Never: award comments, unrevealed answers, other teams' sheets. |
| Server code | Uses the service role (bypasses RLS) **only** in route handlers and scheduled jobs that do their own checks. |

**Who is a quizmaster:** the guild owner, members with the *Manage Server* permission, and members
with a QM role configured per guild (`guild_settings.quizmaster_role_ids`). The bot checks this with
`GET /guilds/{guild}/members/{user}` and the guild's roles. It does not use the user's OAuth token
(that token expires and Supabase does not refresh it). The result is cached in `guild_members` for
10 minutes. RLS reads the cache through `is_quizmaster(guild_id)` and `is_quiz_owner(quiz_id)`
(owner = `quizzes.created_by` and still a QM).

**One QM per quiz in v1** (ADR-020): only the owner edits and runs a quiz, so there are no edit races
between quizmasters. Other QMs of the guild can create their own quizzes. Co-quizmasters are a
possible future addition (§14).

---
## 5. Data model (Postgres, Supabase)

```
guilds            (id = discord guild id, name, icon, bot_installed_at)
guild_settings    (guild_id, quizmaster_role_ids text[])
guild_members     (guild_id, user_id, is_quizmaster, nick, guild_avatar, checked_at) -- cache, §4
profiles          (id = auth.users.id, discord_user_id, username, global_name, avatar_url)

quizzes           (id, guild_id, title, description, status, starts_at, created_by,
                   discord_category_id, default_team_can_post bool default false,
                   score_timing  'per_round' | 'end_only'  default 'end_only',
                   score_visibility 'everyone' | 'own_only' default 'own_only',
                   team_voice_visibility 'team_only' | 'everyone_sees' default 'team_only',
                   awards_enabled bool default true,
                   award_points_on_slide bool default false,                -- forced false when end_only
                   final_published_at, finished_at, exported_at, answers_purged_at,
                   duplicated_from)
signup_forms      (quiz_id, opens_at, closes_at, capacity int null, fields jsonb)
signups           (id, quiz_id, user_id, answers jsonb, preferred_teammate_ids text[],
                   preferred_teammates_text, status 'confirmed'|'waitlisted', created_at)
teams             (id, quiz_id, name, color int, discord_role_id, discord_voice_channel_id)
team_members      (team_id, user_id)

quiz_channels     (id, quiz_id, position, name, type 'text'|'voice',
                   visibility 'participants'|'everyone' default 'participants',
                   team_can_post bool default false, discord_channel_id)

rounds            (id, quiz_id, position, title, status, submission_mode 'web'|'discord',
                   discord_channel_id, team_can_post bool null,               -- null = quiz default
                   discord_post_mode 'live'|'prepost',
                   discord_allowed_kinds text[] default '{image,audio,video,link}',
                   first_bonus numeric[] default '{1}',
                   released_at, closed_at, scores_published_at)
questions         (id, round_id, position, prompt, answer_format, options jsonb, parts int,
                   media jsonb, max_points numeric, released_at, answer_revealed_at)
question_answers  (question_id, answer jsonb, notes)                        -- §5 notes

answer_sheets     (id, round_id, team_id, per_question jsonb, free_text, image_paths text[],
                   submitted_at, submitted_by, version int)                 -- unique (round_id, team_id)
extra_awards      (id, quiz_id, position, title, description, scores_published_at, revealed_at)
score_entries     (id, quiz_id, team_id null, kind, points numeric,
                   round_id null, question_id null,                         -- round kinds
                   extra_award_id null, user_id null, guest_name null,      -- kind 'extra', §5 notes
                   comment, created_by, created_at)                         -- comment: QM-only
discord_messages  (id, quiz_id, round_id, question_id, channel_id, message_id)
exports           (id, quiz_id, requested_by, created_at)
retention_notices (quiz_id, day int, sent_at)                               -- 2, 10, 20, 29
```

Notes:
- `answer_format`: `text`, `multi_part` (`parts` answer fields, each marked on its own), or
  `multiple_choice` (`options`; marked by hand like the others).
- `media`: a list of `{kind: image|audio, path}` (Supabase Storage) or `{kind: video, url}`
  (an external link shown as an embed). Video is never uploaded (§12).
- `question_answers` is its own table. RLS lets team members read a row only when the question's
  `answer_revealed_at` is set.
- `score_entries.comment` is hidden from teams with a view: teams read `team_score_entries` (no
  comment column), never the table directly.
- Points are `numeric` everywhere: negative and decimal values are always allowed.
- An extra award winner is one `score_entries` row of kind `extra`, with exactly one of:
  - `team_id` (team entity);
  - `user_id` (person entity): the points belong to the person, and the view `team_totals` counts
    them for the person's **current** team. If the person moves team, the points move with them; the
    owner can correct this with `adjustment` entries. A person in no team counts for no team;
  - `guest_name` (typed-in name with no team, for fun): shown on the award, never in any team total.
- Names: `profiles.username` is the Discord username (handle), `global_name` the display name;
  `guild_members.nick` is the server nickname and `guild_avatar` the server avatar, refreshed with the
  membership check.

---
## 6. Quiz lifecycle

```
draft ──► signup_open ──► signup_closed ──► running ──► finished ──(30 d)──► answers purged
                                   ▲              │
                                   └──── QM can reopen signup before running
```

Round states:

```
draft ──release──► open ──close──► closed ──(marking)──► marked
                    ▲                │
                    └──── reopen ────┘   (QM, before marking)
```

- **release:** the QM chooses at release time between **Release all** (the main button) and
  **Release next question**. Released questions show on the website (Realtime) and in Discord (§9.2).
- **close:** always by the QM (no automatic deadlines). Answer sheets are locked, posting in the
  round channel is turned off; for `web` rounds the first-bonus entries are generated (§8).
- **Reveal** and **score publish** do not depend on each other or on the round state, except as noted
  in §7.6 and §8.

---
## 7. Flows

### 7.1 Server setup
1. A QM clicks "Add to Discord". The OAuth2 bot invite carries the permissions in §9.
2. The callback stores the guild. The QM can set extra QM roles in guild settings.

### 7.2 Signup
1. The QM sets up the signup form: open/close times, optional capacity, custom fields
   (short text, long text, single choice, multi choice).
2. The participant signs in with Discord. The server checks with the bot that they are a member of the guild.
3. The form shows the fixed fields (Discord identity, filled in automatically), preferred teammates
   (picker of guild members + free text) and the custom fields.
4. When the capacity is reached, new signups get status `waitlisted`. The QM can promote waitlisted
   people. If a confirmed participant withdraws, nobody is promoted automatically; the QM decides.
5. A participant can edit or withdraw their signup until signup closes.

### 7.3 Teams and Discord roles
1. The QM creates teams, using the signups list and teammate preferences.
2. Creating a team creates a Discord role (`POST /guilds/{g}/roles`) with name and colour, and a
   voice channel named after the team in the quiz category. Quiz setting `team_voice_visibility`:
   - `team_only` (default): only the team's role and QMs can see and join the channel;
   - `everyone_sees`: all participants can see it, only the team's role and QMs can join.
3. Adding or removing members calls `PUT/DELETE /guilds/{g}/members/{u}/roles/{r}`.
4. Renaming a team or changing its colour in the app calls `PATCH /guilds/{g}/roles/{r}` and renames
   the voice channel. This works while the bot's highest role is above the team roles; the UI warns
   when it is not.
5. Teams get no private text channel (a voice channel has its own text chat in Discord).
6. When the quiz is finished, the QM can delete the team roles and the quiz category with all its
   channels with one action.

### 7.4 Discord setup for a quiz
Part of quiz setup, before the quiz starts ("Set up Discord" button, can be re-run):
1. The bot creates a category named after the quiz, one text channel per round, one voice channel
   per team (§7.3), and the QM's **custom channels**. Re-running creates missing channels and renames
   changed ones.
   - Custom channels (`quiz_channels`): name, text or voice, visible to `participants` (team roles,
     default) or `everyone` in the server. By default participants can only read text channels and only
     the QM posts (`team_can_post` false); the owner can allow participants to post. The quiz owner can
     always read and post (a member permission overwrite). They are for organisation only (e.g. `#info`,
     `#costume-contest`) and play no part in rounds, the slideshow or scoring. Custom channels are
     visible from the start; they are not hidden like round channels.
2. All round channels are **hidden** from team roles until their round is released. The channels
   exist ahead of time so the QM can still run the quiz in Discord by hand if the website is down.
3. Permissions per round channel: team roles can view after release. They can post only if the
   round's `team_can_post` (or the quiz's `default_team_can_post`, default **false**) allows it.
   QMs and the bot can always view and post.

### 7.5 Running a round
1. **Posting to Discord**, per round (`discord_post_mode`):
   - `live`: questions are posted when they are released (all at once or one by one).
   - `prepost`: the QM posts all questions ahead of time into the still-hidden channel; releasing the
     round only makes the channel visible. Works only with **Release all**; the UI disables
     "Release next question" for `prepost` rounds.
   One message per question, with images and audio attached and video as a link. The message ids
   are stored so posts can be edited or deleted later.
2. **`web` rounds:** teams fill in the round's answer sheet in any mix of:
   - one input per question (several inputs for `multi_part`, radio buttons for `multiple_choice`);
   - a single free-text field;
   - one or more images. Pasting with Ctrl/Cmd+V in the sheet uploads the clipboard image. Images are
     resized and converted to WebP in the browser before upload (max 2 MB after resizing).
   **Submit** saves the whole sheet and sets `submitted_at = now()` (server time). Saving again replaces
   the sheet and moves `submitted_at` forward; the UI warns that this can cost the first bonus.
   Teammates see each other's saves live. A save from a stale `version` asks "a teammate saved in the
   meantime: overwrite / reload?".
3. **`discord` rounds** (e.g. an art round): teams post in the round channel (the channel must allow
   posting). Nothing is uploaded to the app. The QM's submissions view reads the channel live through
   the bot (`GET /channels/{c}/messages`) and groups posts by team (the author's team). A post counts
   only if it has an attachment of an allowed kind or a link (`discord_allowed_kinds`). Text-only
   messages ("omg that's so good") are left out. Discord content is shown but never stored in the
   database.

### 7.6 Marking
1. For `web` rounds the QM sees all answer sheets of a round side by side with the correct answers.
   For `discord` rounds the QM sees the live view from 7.5.3.
2. For each team and question the QM enters `correct` points and optionally `funny` points, each with an
   optional comment that only QMs can see. Any value is allowed; values above the question's max are
   highlighted, not blocked. `adjustment` entries cover everything else.
3. The QM can edit or delete the generated `first` entries.
4. Marking usually happens while the next round is running.

### 7.7 Slideshow (present mode)
- Route `/q/{quizId}/present`: full screen, keyboard navigation (←/→, F for fullscreen).
- Slides are generated from the quiz: title, round intro, one slide per question (text, images, audio
  player, video embed), extra award slides (§7.9), scoreboard slides at the end (§8).
- **Answer reveal:** each question slide has a **Reveal answer** button. It can be pressed at any time
  after the round has been released (typically round *x* is revealed after round *x+1* is done). If
  not every team has submitted round *x* yet (no answer sheet for `web` rounds; round not closed for
  `discord` rounds), a warning lists the teams missing and asks to confirm. It never blocks.
- A reveal sets `answer_revealed_at`. The answer appears live (Realtime) on the teams' website, next
  to their own submitted answer. Answers are **never** posted to Discord.
- The current slide is broadcast on a Realtime channel. Team pages can follow along ("follow presenter").

### 7.8 Quiz main page (QM)
Outside the slideshow, the QM's quiz page has:
- **Duplicate quiz:** a new draft with the same rounds, questions, media and settings; no signups,
  teams, Discord ids or scores.
- **Download as zip:** all quiz data (§11.1).

### 7.9 Extra awards
Turned on or off per quiz (`awards_enabled`, default on). When off, the award UI, slides and
scoreboard columns are hidden.
1. The QM creates award categories (e.g. "Best dressed", "Funniest team") at any time, separate from
   rounds.
2. The QM adds one or more entities to an award with one type-to-search picker. Results are in this
   order: **teams** (by name), **people** (the quiz's team members, matched case-insensitively on
   Discord username, display name and server nickname, shown with avatar, nickname, @username and
   team), and last **"Add '…' as a name without team"**. People can come from the same team or from
   different teams.
3. The QM gives each entity any points (negative and decimals allowed). Each entity is one `extra`
   score entry; a person's points count for their current team, a guest name's for none (§5).
4. Publishing follows the score settings (§8): in `per_round` mode each award has its own publish
   button; in `end_only` mode awards appear at the final publish.
5. **Slideshow:** with awards on, there is one slide per award, before the final scoreboard. The slide
   shows the award title. One click reveals **all** winners at once: their avatars grow and spin into
   place (CSS / Web Animations) with one "tada" fanfare.
   - A person shows their server avatar if they have one, else their Discord avatar, else Discord's
     default avatar. The avatar is fetched through the bot when the slideshow loads.
   - A team shows a cluster of its members' avatars with the team name.
   - A guest name shows a neutral placeholder with initials and no team colour.
   - Every person and team avatar has a border in its team's role colour, so the audience sees which
     team gets the points.
   - Points under each winner only if `award_points_on_slide` is on (default off). With
     `score_timing = end_only` that option is unavailable and off.
   - The fanfare is generated in the browser with the Web Audio API or is a CC0 file. No licensed media
     ships with the app (§12). Revealing sets `extra_awards.revealed_at`.

---
## 8. Scoring and score publishing

- Team total = sum of all its score entries, including extra awards. The scoreboard always shows
  a **per-round breakdown**, one column **per extra award** (with the people who earned person points;
  guest names appear on the award, not in team totals),
  and the split into correct / funny / first / adjustment / extra.
- **First bonus** (`web` rounds only, set per round): when a round closes, the answer sheets are
  ordered by `submitted_at` ascending. The team at rank *i* gets `first_bonus[i]` as a `first` entry.
  The default `{1}` gives 1 point to the first team only; `{3,2,1}` covers three; `{}` turns it off.
  Ties on equal timestamps (microsecond precision) are broken by sheet id and logged. For `discord`
  rounds the QM gives any bonus by hand.

**Score settings** (per quiz, two switches, three valid combinations):

| `score_timing` | `score_visibility` | Teams see during the quiz |
|----------------|--------------------|---------------------------|
| `end_only` (default) | (fixed to `own_only`, switch greyed out) | The scoreboard component, greyed out, with "Your quizmaster *QM name* is hiding the score on purpose." |
| `per_round` | `own_only` | Their own scores for rounds the QM has published. |
| `per_round` | `everyone` | All teams' scores for published rounds. |

- In `per_round` mode the QM publishes a round's scores, or an extra award's points, with a button
  (`scores_published_at`). This is independent of answer reveals and of award slides.
- **Final publish:** the QM presents the scoreboard at the end of the slideshow and publishes the
  final result (`final_published_at`). From then on, everyone in the quiz sees every team's points
  and per-round breakdown, whatever the settings.

---
## 9. Discord integration

The app talks to Discord through **REST only**, with the bot token on the server. It does not open
a gateway connection (ADR-004).

### 9.1 Calls

| Need | Endpoint |
|------|----------|
| QM check, membership check | `GET /guilds/{g}/members/{u}`, `GET /guilds/{g}/roles` |
| Teammate picker | `GET /guilds/{g}/members/search?query=` (matches the start of username and server nickname; *Server Members* privileged intent) |
| Team roles | `POST/PATCH/DELETE /guilds/{g}/roles[/{r}]`, `PUT/DELETE /guilds/{g}/members/{u}/roles/{r}` |
| Quiz category, round channels, visibility | `POST /guilds/{g}/channels`, `PATCH /channels/{c}`, `PUT /channels/{c}/permissions/{role}` |
| Questions | `POST/PATCH/DELETE /channels/{c}/messages[/{m}]` |
| `discord` round submissions | `GET /channels/{c}/messages` (*Message Content* privileged intent) |
| Avatars for award slides | `GET /guilds/{g}/members/{u}` (`avatar` = server avatar, else `user.avatar`) |
| Retention DMs | `POST /users/@me/channels` then `POST /channels/{dm}/messages` |
| Slash commands (later) | HTTP interactions endpoint `POST /api/discord/interactions`, Ed25519-verified |

Bot permissions: View Channels, Send Messages, Embed Links, Attach Files, Read Message History,
Manage Roles, Manage Channels, Connect (to set voice channel permission overwrites).
Privileged intents (developer portal): Server Members, Message Content. Both are free and need no
verification below 100 servers.

### 9.2 Rate limits
Every call goes through one client. On HTTP 429 it waits for `retry_after` and retries. It also reads
the `X-RateLimit-*` headers per route bucket. Discord setup for a quiz (one category, ~8 round channels, one voice channel per team,
custom channels, permission overwrites) and posting a round (10–20 messages) stay within the limits and inside a
serverless function's time limit. If that changes, split the work into several requests driven by
the browser.

---
## 10. Scheduled work

Rounds have no automatic deadlines; the QM closes them. The only scheduled work is retention, run
once a day by a Vercel Cron job that calls a route handler protected by `CRON_SECRET` (ADR-013).

| Job | Schedule | Does |
|-----|----------|------|
| Retention notices | daily | DMs the quiz owner on days 2, 10, 20 and 29 after `finished_at` while `exported_at` is null. |
| Retention purge | daily | On day 30, deletes answer sheets and answer images of finished quizzes (§11.2). |

---
## 11. Export and retention

### 11.1 Download as zip
- Button on the QM's quiz page (not in the slideshow). The zip contains: quiz settings, rounds,
  questions and answers (JSON + a readable HTML summary), question media, signups, teams, custom
  channels, extra awards, score entries
  including comments, answer sheets with their images, and the files and links of `discord` round
  posts, fetched from Discord at export time (only posts that still exist).
- The zip is built **in the browser** (streaming, e.g. `fflate`), file by file, from signed Storage
  URLs and a server route that lists the Discord posts and proxies their files. A big quiz would not
  fit in a serverless function's memory and time limit.
- A finished download sets `quizzes.exported_at`, which stops the retention notices.

### 11.2 Retention
- 30 days after `finished_at`, the purge deletes **answer sheets and answer images**. The quiz,
  questions, question media, teams, extra awards and score entries stay, so the quiz can be duplicated and the scores
  remain. It happens on day 30 whether or not the quiz was exported.
- Before that, the bot DMs the quiz owner on days 2, 10, 20 and 29 unless the quiz has been
  exported. If a DM fails (the user does not accept DMs), the QM's quiz page shows a banner instead.
- The guild page shows storage use against the free-tier limit.

---
## 12. Non-functional

| Concern | Target |
|---------|--------|
| Cost | 0 kr/month: Supabase Free, Vercel Hobby, GitHub Actions (public repo). Limits in ADR-002/005. |
| Storage | Images resized to WebP ≤ 2 MB; question audio ≤ 10 MB; video only as links; answer media purged after 30 days. |
| Scale | Tens of teams per quiz, a few quizzes a week. No horizontal scaling work. |
| Latency | Release/reveal → visible on the web in < 2 s (Realtime); Discord posts in < 10 s for 20 questions. |
| Privacy | Store only the Discord id, display name and avatar URL, plus signup answers. No e-mail addresses. Discord round posts are never stored. A participant can delete their data (signup + profile; team awards stay). |
| Security | RLS on every table; secrets only in server env; OAuth `state` checked; interactions signature and `CRON_SECRET` checked. |
| Licensed media | None ships with the app: sounds, images and fonts are CC0 / open-licensed or generated. |
| Language | English UI through an i18n library (`next-intl`), so more languages can be added without a rewrite. |
| Observability | Vercel function logs + Supabase logs; structured JSON logs with a request id. |

---
## 13. Open questions

None at the moment.

---
## 14. Possible future additions

- **Multiple quizmasters per quiz** (co-hosts): needs edit-race handling, e.g. optimistic `version`
  checks on quiz, question and score edits like the answer sheets have, and live presence in the editor.
- Transfer of quiz ownership.
- Slash commands (TASKS epic 12).
