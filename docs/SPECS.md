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
| **Quizmaster (QM)** | A guild member with Discord rights to manage the server, or its channels and roles (see §4.1). |
| **Quiz owner** | The one QM who edits and runs a quiz (`quizzes.owner_id`). Starts as the creator; can be transferred (§4). |
| **Quiz** | One quiz event: settings, signup form, rounds, teams, scores. In Discord: one category. |
| **Round** | An ordered group of questions. In Discord: one channel in the quiz category. |
| **Question** | Prompt, optional media, answer format, the correct answer (hidden until revealed) and max points (a guide, not a cap). |
| **Submission mode** | Per round: `web` (answer sheet on the website, default) or `discord` (teams post files/links in the round channel). |
| **Signup** | A participant's registration: form answers + preferred teammates. Status `confirmed` or `waitlisted`. |
| **Participant role** | One Discord role per quiz (name and colour set by the owner), given to every confirmed participant. Opens round and custom channels. |
| **Team** | A group of participants with a Discord role (name + colour) and a voice channel, managed by the app. |
| **Answer sheet** | One team's shared answers for one `web` round: an autosaved **draft** and the last **submitted** copy. |
| **Submitted at** | Time of the team's *latest* Submit. Earlier submits are not kept. Draft autosaves never change it. |
| **Score entry** | A points row of kind `correct`, `funny`, `first`, `adjustment` or `extra`. Belongs to a team, or for `extra` to a person or guest name. Any value: negative, decimal, above max. |
| **Extra award** | A quiz-level award category outside the rounds, e.g. "Best dressed", "Funniest team". Its winners are one or more entities. |
| **Entity** | An extra award winner: a team, a person (team member), or a typed-in guest name with no team. Several entities per award, mixed, from the same or different teams. |
| **Team voice channel** | A Discord voice channel per team, created by the bot. |
| **Custom channel** | A text or voice channel the owner adds to the quiz category for organisation (e.g. `#info`). Not part of rounds, presenting or scoring. |
| **First bonus** | Per-round list of points by submission rank. Default `{1}`; only applied to `web` rounds. |
| **Release** | Making a round's questions visible to teams (web + Discord). |
| **Reveal** | Showing a question's correct answer, from the slideshow, live to all teams. |
| **Score publish** | Making marked scores visible to teams, per round or once at the end (§8). |
| **Slideshow** | The present mode: full-screen slides of the quiz, run by the owner. |
| **Snowflake** | A Discord id (guild, user, role, channel, message). Always a string, never a number (§5.1). |

---
## 3. Users and authentication

- Sign-in is **Discord OAuth only**, through Supabase Auth's Discord provider (ADR-003). No passwords.
- Supabase's Discord provider always requests `identify` and `email`, and stores the e-mail address in
  its own `auth.users` table. quizcord **never reads, shows, exports or sends to** that address. The
  app also requests `guilds` (the user's servers, for the server picker).
- **Trusted Discord id** (ADR-021): a user's Discord id is taken only from `auth.identities.provider_id`
  (provider `discord`) by a `SECURITY DEFINER` trigger that fills `profiles.discord_user_id`. Users can
  edit their own `user_metadata`, so it is **never** used for authorization. `authenticated` has no
  update right on `profiles.discord_user_id`.
- A `profiles` row mirrors the Discord identity (username, display name, avatar) and is updated on each login.
  Only the trigger writes `profiles`; `authenticated` cannot insert rows. Manual identity linking is
  turned off in Supabase Auth.
- **One Discord account per user, ever** (ADR-021): Supabase links a new login to an existing user
  automatically when both have the same verified e-mail (checked in Supabase's source). If an e-mail
  address moves from one Discord account to another, the second person would sign in as the first.
  A trigger on `auth.identities` therefore refuses a second `discord` identity with a different
  `provider_id` on an existing user; that login fails with a clear message. A test inserts such an
  identity and expects the refusal.
- Every policy helper also requires `profiles.deleted_at is null`, so a deleted account stops working
  at once, not when its access token expires.
- Supabase rejects Discord accounts without an e-mail address (phone-only accounts). The login page
  shows a clear message for that case.
- Redirect URLs are an exact allow-list: the prod URL, and on staging only the project's own preview
  pattern, never `*.vercel.app` (anyone can deploy there and receive a login code).
- Sessions are Supabase JWTs in HTTP-only cookies (`@supabase/ssr`). The browser never sees the
  service-role key, the bot token or R2 credentials.

---
## 4. Authorization

The database is the security boundary. Every table has Postgres Row Level Security (RLS) (ADR-002).

| Actor | Can |
|-------|-----|
| Member of the guild | Read open signup forms of that guild's quizzes; sign up (not for a quiz they own). |
| Quizmaster of a guild | Create quizzes in that guild. |
| Quiz owner | Full control over their quiz: teams, roles, channels, marking, awards, export. Must still be a QM of the guild. |
| Guild owner / *Manage Server* member | Transfer the ownership of any quiz in the guild to another QM (§4.2). |
| Confirmed participant | Read released questions and revealed answers (also without a team); read final results after the final publish. |
| Team member | Also: read/write their team's draft and submit while the round is open; read scores as the quiz's score settings allow (§8). Never: score comments, private notes, unrevealed answers, other teams' sheets. |
| Anyone signed in | Their own profile. Other profiles only of people in the same quiz (participants and owner). Signups: only their own; the owner reads all of their quiz. `guild_members`: no direct access (helper functions only). |
| Server code | Uses the service role (bypasses RLS) **only** in route handlers and the daily job, after its own checks. |

### 4.1 Quizmaster check and the membership cache
**Who is a quizmaster** (ADR-029): the guild owner, and members whose guild-level permissions
include *Administrator*, *Manage Server*, or both *Manage Channels* and *Manage Roles*. The app makes
the bot create channels and roles, so only people who could do that themselves in Discord may use it.
There is no configurable QM role. The server computes the permissions with the bot
(`GET /guilds/{g}/members/{u}` + `GET /guilds/{g}/roles`), never with the user's OAuth token (it
expires and Supabase does not refresh it).

The result is cached in `guild_members` (ADR-022):
- Only server code writes the cache. Policies read it through `is_quizmaster(guild_id)` and
  `is_quiz_owner(quiz_id)`.
- A cache row is valid for **10 minutes**. Server code refreshes it on page loads and before writes.
  While an owner view (editor, marking, slideshow) is open, a server heartbeat refreshes the owner's
  row every 5 minutes, because those views write to Supabase directly. Policies deny older rows.
- The row stores `is_guild_owner`, `can_manage_server` (Administrator or Manage Server) and
  `is_quizmaster` separately, because ownership transfer needs the narrower check. The guild owner is
  recognised with `GET /guilds/{g}` (`owner_id`).
- **Grace window:** if a refresh fails because *Discord* answered 5xx or 429, `refresh_failed_at` is
  recorded and the last answer stays valid for **6 hours**, but only for the owner of a quiz that is
  `running`. The grace applies only when `refresh_failed_at > checked_at`; "nobody refreshed" or a
  refusal by the app's own rate limiter never counts. A refresh that *succeeds* and says "no longer
  QM" ends access at once.
- Team membership in the guild is re-checked at signup and when a person is added to a team.
- Negative answers ("not a member", "not a QM") are cached too, and checks are rate limited per user
  and guild (§9.2), so nobody can make the bot spam Discord. Owners of running quizzes are exempt from
  the per-guild limit, so other members cannot use it up to lock the owner out.
- Rows not refreshed for 30 days are deleted (they hold nicknames and avatars of people who may
  never have signed in).

### 4.2 One owner per quiz
**One QM per quiz in v1** (ADR-020): only the owner edits and runs a quiz, so quizmasters never race
each other's edits. Other QMs create their own quizzes. Co-quizmasters are a possible future addition (§16).

`quizzes.owner_id` is separate from `created_by`. The guild owner or a *Manage Server* member can
transfer ownership to any QM of the guild with a "Transfer owner" action (an RPC). That covers an
owner who leaves the server, loses QM rights or deletes their account.
- The owner can never be a participant of their own quiz (no signup, no team membership).
- **Transfer screen:** shows only the quiz title, current owner, status and the QMs who can take over,
  never quiz content. Transferring while the quiz is `running` and its owner is still a QM needs a
  second confirm that names the active owner.
- **Transfer:** the RPC writes `quiz_audit` and DMs the previous owner (who, when, to whom). The
  browser of whoever made the transfer then runs the Discord steps right away: first remove the old
  owner's member overwrites, then add the new owner's (§7.4).
- **Transfer to a participant:** only possible as "transfer to myself" by a Manage Server member who
  plays. The RPC takes `confirm_spoiler`; without it, it refuses. With it, it writes the audit entry
  itself and removes that person's signup and team membership.
- **Orphaned quiz:** when a refresh says the owner of a quiz is no longer a QM, the former owner sees
  why, the quiz page shows server admins an "orphaned quiz, transfer it" banner, the guild owner gets
  one DM per orphan event, and removing the former owner's member overwrites is queued.
- `quiz_audit` is append-only: RPCs insert, nobody can update. It records transfers,
  spoiler-warning confirmations, team moves during open rounds, reopen-after-reveal and unpublish.
  `details` holds ids only, never names. Its rows are deleted only with the quiz (§11.4).

**Spoiler warning:** before a participant transfers a quiz to themselves, the app warns: "You are a
participant in this quiz. Continuing removes you from it and shows you questions and answers that
other players can't see yet." They must confirm; it never blocks. The confirmation is logged in
`quiz_audit` by the transfer RPC itself.

Discord note: the setup screen tells the owner that members with *Administrator* see every channel
(including hidden round channels with pre-posted questions), and that members with *Manage Roles*
above the quiz roles can give themselves any team role. The app cannot prevent either.

---
## 5. Data model (Postgres, Supabase)

### 5.1 Identifier conventions (ADR-021)
- App tables use `uuid` primary keys. Every reference to a person who has an account is a `uuid` FK
  to `profiles.id`.
- Discord ids are **snowflakes**: `text` in SQL and a branded `Snowflake` string type in
  `packages/core`, validated by zod (`/^\d{17,20}$/`). They are never converted to `number`, because
  snowflakes are larger than JavaScript can represent exactly. Exceptions are tables that also hold
  people without an account (`guild_members`, `preferred_teammate_ids`), which key on the snowflake.

### 5.2 Tables

```
guilds            (id snowflake, name, icon, bot_installed_at, bot_removed_at)
guild_members     (guild_id, discord_user_id, is_guild_owner, can_manage_server, is_quizmaster,
                   nick, guild_avatar, checked_at, refresh_failed_at)       -- cache, §4.1
profiles          (id = auth.users.id, discord_user_id unique, username, global_name, avatar_url,
                   deleted_at)

quizzes           (id, guild_id, title, description, status, starts_at,
                   created_by → profiles null, owner_id → profiles,
                   participant_role_name, participant_role_color int,
                   default_team_can_post bool default false,
                   score_timing  'per_round' | 'end_only'  default 'end_only',
                   score_visibility 'everyone' | 'own_only' default 'own_only',
                   team_voice_visibility 'team_only' | 'everyone_sees' default 'team_only',
                   awards_enabled bool default true,
                   award_points_on_slide bool default false,                -- forced false when end_only
                   final_published_at, finished_at, exported_at, answers_purged_at,
                   duplicated_from)
signup_forms      (quiz_id, opens_at, closes_at, capacity int null, fields jsonb)
signups           (id, quiz_id, user_id → profiles, answers jsonb, preferred_teammate_ids snowflake[],
                   preferred_teammates_text, status 'confirmed'|'waitlisted', created_at)
teams             (id, quiz_id, name, color int)
team_members      (quiz_id, team_id, user_id → profiles)                    -- unique (quiz_id, user_id);
                                                                             -- FK (quiz_id, user_id) → signups, must be confirmed

quiz_channels     (id, quiz_id, position, name, type 'text'|'voice',
                   visibility 'participants'|'everyone' default 'participants',
                   team_can_post bool default false)

rounds            (id, quiz_id, position, title, status, submission_mode 'web'|'discord',
                   team_can_post bool null,                                 -- null = quiz default
                   discord_post_mode 'live'|'prepost',
                   discord_allowed_kinds text[] default '{image,audio,video,link}',
                   first_bonus numeric[] default '{1}',                     -- ignored for discord rounds
                   released_at, closed_at, scores_published_at)
questions         (id, round_id, position, prompt, answer_format, options jsonb, parts int,
                   media jsonb, max_points numeric, released_at, answer_revealed_at)
question_answers  (question_id, answer jsonb)                              -- readable after reveal
question_notes    (question_id, notes)                                     -- owner-only

answer_sheets     (id, round_id, team_id,                                   -- unique (round_id, team_id)
                   draft jsonb, draft_version int, draft_saved_by → profiles null, draft_saved_at,
                   submitted jsonb null, submitted_at null, submitted_by → profiles null)
extra_awards      (id, quiz_id, position, title, description, scores_published_at, revealed_at)
score_entries     (id, quiz_id, kind, points numeric, part int null,
                   team_id null, round_id null, question_id null,
                   extra_award_id null, user_id → profiles null, guest_name null,
                   frozen_team_id null,                                     -- set at final publish
                   created_at, updated_at)
score_comments    (score_entry_id, comment)                                 -- owner-only table
media_objects     (id, quiz_id, scope 'question'|'solution'|'answer', r2_key, content_type, bytes,
                   status 'pending'|'ok', uploaded_by → profiles null, created_at)

discord_objects   (id, quiz_id, kind, local_id, discord_id snowflake null,  -- unique (kind, local_id); server-only writes
                   status 'pending'|'ok'|'error', last_error, updated_at)
retention_notices (quiz_id, day int, sent_at)                               -- 2, 10, 20, 29
quiz_audit        (id, quiz_id, actor_id → profiles null, action, details jsonb, created_at) -- append-only
rate_limits       (key, window_start, count)                               -- §9.2
```

### 5.3 Notes
- `answer_format`: `text`, `multi_part` (`parts` answer fields, each marked on its own via
  `score_entries.part`), or `multiple_choice` (`options`; marked by hand like the others).
- `media`: a list of `{kind: image|audio, media_object_id}` (Cloudflare R2, §11.3) or
  `{kind: video, url}` (a YouTube or other link, shown as an embed). Video is never uploaded.
- `question_answers` is its own table. RLS lets participants read a row only when the question's
  `answer_revealed_at` is set. The correct multiple-choice option is stored only here, never in
  `questions.options`. Owner notes live in `question_notes`, which only the owner can read.
- Media that belongs to the correct answer (e.g. the picture shown at reveal) has scope `solution`:
  it is served only after reveal and is not purged with the answers.
- **Every child row belongs to its own quiz** (ADR-031): tables that carry a copied `quiz_id` use
  composite foreign keys (e.g. `(team_id, quiz_id) → teams(id, quiz_id)`), parent columns cannot be
  changed after insert, and every UPDATE policy has a `WITH CHECK`. A person entity must be a team
  member of the same quiz.
- Text fields have length limits in zod and as database CHECKs; drafts are at most 64 KB.
- **Score comments** live in `score_comments`, readable only by the owner. Teams cannot select them in
  any way, including through views.
- **Uniqueness of score entries** (ADR-009), so a double click can never count points twice:
  - `correct` / `funny`: unique `(question_id, team_id, coalesce(part, 0), kind)`; saving a cell updates it;
  - `first`: unique `(round_id, team_id)`;
  - `adjustment`, `extra`: free rows, edited by id.
- Points are `numeric` everywhere: negative and decimal values are always allowed.
- An extra award winner is one `score_entries` row of kind `extra`, with exactly one of `team_id`,
  `user_id` or `guest_name` (check constraint):
  - `team_id`: a team entity;
  - `user_id`: a person entity. Until the final publish, the points count for the person's **current**
    team (they move if the person moves; the owner can correct with `adjustment` rows). At final
    publish, `frozen_team_id` is set, and published results never change afterwards (ADR-018).
    A person in no team counts for no team;
  - `guest_name`: a typed-in name with no team, for fun. Shown on the award, never in any team total.
- Discord ids of created objects (category, round channels, team roles, team voice channels, participant
  role, custom channels, question messages) live in `discord_objects`, not on the app tables (ADR-023).
- Names: `profiles.username` is the Discord username (handle), `global_name` the display name;
  `guild_members.nick` is the server nickname and `guild_avatar` the server avatar.

### 5.4 Views and functions
- Every view is created `WITH (security_invoker = true)`, so it runs under the caller's RLS. A plain
  view would run as its owner and skip RLS.
- The score visibility rule of §8 is one SQL function, `can_see_scores(quiz_id, team_id, round_id |
  extra_award_id)`. Both the policies and the scoreboard view use it.
- State changes and answer sheet writes go through RPCs (`SECURITY DEFINER` functions with their own
  checks). `authenticated` has no direct UPDATE right on status and lifecycle columns (ADR-024).
- **Privilege baseline** (ADR-031):
  - Default privileges revoke EXECUTE on functions from `PUBLIC` and `anon`; each RPC is granted
    explicitly. Internal functions (cache writes, purge, triggers) live in a `private` schema that the
    API does not expose.
  - Every `SECURITY DEFINER` function sets `search_path = ''`, uses fully qualified names, and takes
    the caller only from `auth.uid()`, never from an argument.
  - Table-level INSERT/UPDATE grants are revoked; UPDATE is granted column by column where the browser
    writes directly.
  - A pgTAP test lists every function the API exposes and who can execute it.

### 5.5 Deleting people and data (ADR-025)
- **Participant deletes their account:** the Supabase auth user (with its e-mail and identities) is
  deleted. The `profiles` row stays, anonymised (`deleted_at`, names → "Deleted user", avatar and
  Discord id removed), so rows that point to it, and published scores, never change. `profiles.id`
  therefore has no FK to `auth.users`. Their signup answers are deleted. Signing in again later
  creates a new profile.
- `quizzes.owner_id`: before an owner deletes their account, the app lists their quizzes and asks
  them to transfer them. If the account disappears anyway, the guild owner or a *Manage Server* member
  transfers the quiz (§4.2).
- **Bot removed from a guild:** when a Discord call fails, the code reads Discord's JSON error `code`
  (not only the HTTP status) and then confirms with `GET /guilds/{g}`. Only *Unknown Guild* or
  *Missing Access* there sets `guilds.bot_removed_at`. Discord actions are then disabled in the UI and
  web data stays. Adding the bot again clears it and queues a repair of every quiz's overwrites.
- All FKs are declared with an explicit `ON DELETE` rule in the migration that creates them.

---
## 6. Lifecycles

Quiz:

```
draft ──► signup_open ──► signup_closed ──► running ──► finished ──(30 d)──► answers purged
                                   ▲              │
                                   └──── owner can reopen signup before running
```

- `starts_at` is required before signup opens.
- `starts_at` cannot change once the quiz is `running`.
- `→ finished`: by the owner, or automatically by the daily job **7 days after `starts_at`**, from
  `signup_open` or any later status (the owner gets a DM). Finishing closes open rounds and generates
  first bonuses for rounds that have none. It freezes nothing; only the final publish does. That starts
  the 30-day retention (§11.2).
- **After finish** the owner can still mark, and do or redo the final publish, until the purge removes
  the answers.

Round:

```
draft ──release──► open ──close──► closed
                    ▲                │
                    └──── reopen ────┘   (owner, until the round's scores are published)
```

- **release:** the owner chooses between **Release all** (the main button) and **Release next
  question**. Released questions show on the website and in Discord (§7.5).
- **close:** always by the owner (no automatic deadlines). Sheets are locked, posting in the round
  channel is turned off, and for `web` rounds the first-bonus entries are generated (§8).
- **reopen:** allowed until the round's scores are published and never after the final publish. If any
  answer in the round has been revealed, the owner gets a warning ("teams have seen the solutions")
  and must confirm; it is logged in `quiz_audit`. Closing again regenerates the `first` entries after a
  confirm that shows the change. Marking can go on in any state after release; there is no separate
  "marked" state.
- **After the final publish** every score write is refused (marking, awards, first bonus, team changes
  that affect totals). **Unpublish to correct** clears `final_published_at` but keeps `frozen_team_id`,
  is logged, and the owner publishes again. Republishing refreshes `frozen_team_id` only for people who
  are still team members, so nobody's points disappear (ADR-032).
- **Reveal** and **score publish** do not depend on each other or on the round state, except as noted
  in §7.7 and §8.
- Transitions run only through RPCs that check an allowed-transition table in `packages/core`, which
  is unit-tested (ADR-024).

---
## 7. Flows

### 7.1 Server setup
1. A QM clicks "Add to Discord". The OAuth2 bot invite carries the permissions in §9.
2. The callback checks the OAuth `state` against the session and confirms with `GET /guilds/{g}` that
   the bot really is in the guild named in the callback, then stores it.

### 7.2 Signup
1. The owner sets up the signup form: open/close times, optional capacity, custom fields
   (short text, long text, single choice, multi choice).
2. The participant signs in with Discord. The server checks with the bot that they are a member of the
   guild. The owner cannot sign up for their own quiz.
3. The form shows the fixed fields (Discord identity, filled in automatically), preferred teammates
   (picker of guild members + free text) and the custom fields.
4. When the capacity is reached, new signups get status `waitlisted`. The owner can promote waitlisted
   people at any time before the quiz is finished. If a confirmed participant withdraws, nobody is
   promoted automatically; the owner decides. Lowering the capacity never demotes anyone.
5. The signup RPC locks the signup form row, so two parallel signups cannot both pass the capacity
   limit. Preferred-teammate ids are kept only if they came from search results in that guild (at most 10).
6. A participant can edit or withdraw their signup until signup closes. Withdrawing also removes them
   from their team and takes away their roles.
7. Confirmed participants get the quiz's **participant role**; withdrawing or being waitlisted removes it.

### 7.3 Teams and Discord roles
1. The owner creates teams, using the signups list and teammate preferences.
2. Creating a team creates a Discord role with name and colour, and a voice channel named after the
   team in the quiz category. Quiz setting `team_voice_visibility`:
   - `team_only` (default): only the team's role and the owner can see and join the channel;
   - `everyone_sees`: the participant role can see it, only the team's role and the owner can join.
3. Adding or removing members adds or removes their team role. Only confirmed participants can be
   in a team; waitlisting or withdrawing removes the team membership in the same RPC.
   - **Moving a person during an open `web` round:** the sheet stays with the team; the person loses
     access to the old team's sheet at once (live messages carry ids only, so a still-open old
     subscription shows nothing new). Because they have seen the old team's answers, the owner gets a warning ("X has seen
     Team A's answers for Round 3") and must confirm; the move is logged in `quiz_audit`.
   - Creating a team checks the 50-channel limit (§7.4) and the guild's role and channel totals
     (Discord allows 250 roles and 500 channels per server).
4. Renaming a team or changing its colour updates the role and renames the voice channel. This works
   while the bot's highest role is above the team and participant roles; the UI warns when it is not.
5. Teams get no private text channel (a voice channel has its own text chat in Discord).
6. When the quiz is finished, the owner can delete the quiz's roles and its category with all channels
   in one action. Channels are deleted one by one before the category (deleting a category in Discord
   does not delete its channels).
7. **Repair roles:** a sync step re-grants the participant and team roles to current guild members
   (people who left and rejoined the server lose their roles) and flags members who are gone.

### 7.4 Discord setup for a quiz
Part of quiz setup, before the quiz starts ("Set up Discord" button, can be re-run, ADR-023):
1. The bot creates the participant role (name and colour set by the owner), one category named
   after the quiz, one text channel per round, one voice channel per team (§7.3), and the owner's
   **custom channels**. Re-running repairs: missing objects are created, changed names updated.
2. **50-channel limit:** a Discord category holds at most 50 channels. Setup, and every action that
   adds a round, team or custom channel later, counts round channels + team voice channels + custom
   channels and refuses with "Round channels (x), team
   voice channels (y) and custom channels (z) cannot exceed 50 in total (now N)." The team and
   channel editors show the running count.
3. Round channels are **hidden** until their round is released. They exist ahead of time so the owner
   can still run the quiz in Discord by hand if the website is down.
4. Custom channels are for organisation only (e.g. `#info`, `#costume-contest`) and play no part in
   rounds, the slideshow or scoring. They are visible from the start.
5. Roles are created with `permissions: "0"` and `mentionable: false`. Role and channel ids are always
   resolved through `discord_objects`, never taken from the browser.

**Permission matrix** (ADR-026). Every channel denies `@everyone` *View*, and allows the **bot's
own role** and the **owner** (member overwrite) to view, post and connect:

| Channel | Participant role | Team role | `@everyone` |
|---------|------------------|-----------|-------------|
| Round channel, before release | – | – | – |
| Round channel, after release | View, read history; Send if the round allows posting | – | – |
| Custom channel, `participants` | View; Send only if `team_can_post` (default read-only) | – | – |
| Custom channel, `everyone` | (as `@everyone`) | – | View; Send only if `team_can_post` |
| Team voice, `team_only` | – | View, Connect, Speak | – |
| Team voice, `everyone_sees` | View | View, Connect, Speak | – |

Release is one permission change on one role (the participant role), not one per team.

### 7.5 Running a round
1. **Posting to Discord**, per round (`discord_post_mode`):
   - `live`: questions are posted when they are released (all at once or one by one).
   - `prepost`: the owner posts all questions ahead of time into the still-hidden channel; releasing the
     round only makes the channel visible. Works only with **Release all**; the UI disables
     "Release next question" for `prepost` rounds.
   One message per question, with images and audio attached and video as a link. Each message is a
   `discord_objects` row, so a retry never posts a question twice (§9.2).
2. **`web` rounds:** teams fill in the round's answer sheet in any mix of:
   - one input per question (several inputs for `multi_part`, radio buttons for `multiple_choice`);
   - a single free-text field;
   - one or more images. Pasting with Ctrl/Cmd+V in the sheet uploads the clipboard image. Images are
     resized and converted to WebP in the browser before upload (max 2 MB after resizing).

   **Drafts and Submit** (ADR-008):
   - The **draft** autosaves (debounced) and syncs to teammates live. Autosave never touches
     `submitted_at`. A save from a stale `draft_version` merges if other fields changed, or asks
     "a teammate changed this field: keep theirs / use mine?".
   - **Submit** copies the draft to `submitted` and sets `submitted_at = now()` (server time).
     Submitting again replaces it and moves `submitted_at` forward; the UI warns that this can cost
     the first bonus. Last submit wins.
   - Save and Submit are RPCs that lock the round row (`SELECT … FOR UPDATE`) and check it is `open`.
     Close takes the same lock, so no save can slip in after the first-bonus ranking.
   - At close, a team with a draft but no submit is shown to the owner as "not submitted, draft
     available". It gets no first bonus; the owner may still mark the draft.
   - Submit is refused when every answer field and image is empty, so a blank sheet cannot win the
     first bonus.
   - At most 10 answer images per sheet (§11.3).
3. **`discord` rounds** (e.g. an art round): teams post in the round channel (a `discord` round always
   allows posting while it is open). The view shows the channel as it is now; posts edited or deleted
   later are shown as they are. Nothing is uploaded to the app. The owner's submissions view reads the channel live through
   the bot (`GET /channels/{c}/messages`) and groups posts by team (the author's team). A post counts
   only if it has an attachment of an allowed kind or a link (`discord_allowed_kinds`). Text-only
   messages ("omg that's so good") are left out. Discord content is shown but never stored.

### 7.6 Marking
1. For `web` rounds the owner sees all submitted sheets of a round side by side with the correct
   answers. For `discord` rounds the owner sees the live view from 7.5.3.
2. For each team and question (and each part of a `multi_part` question) the owner enters `correct`
   points and optionally `funny` points, each with an optional owner-only comment. Any value is allowed;
   values above the question's max are highlighted, not blocked. `adjustment` entries cover the rest.
3. The owner can edit or delete the generated `first` entries.
4. Marking usually happens while the next round is running.

### 7.7 Slideshow (present mode)
- Route `/q/{quizId}/present`: full screen, keyboard navigation (←/→, F for fullscreen).
- Slides are generated from the quiz: title, round intro, one slide per question (text, images, audio
  player, video embed), extra award slides (§7.9), scoreboard slides at the end (§8).
- **Answer reveal:** each question slide has a **Reveal answer** button. It can be pressed at any time
  after the round has been released (typically round *x* is revealed after round *x+1* is done). If
  not every team has submitted round *x* yet (no submit for `web` rounds; round not closed for
  `discord` rounds), a warning lists the teams missing and asks to confirm. It never blocks.
- A reveal sets `answer_revealed_at`. The answer appears live on the teams' website, next to their own
  submitted answer. Answers are **never** posted to Discord.
- "Follow presenter": the current slide is broadcast on the quiz's presenter channel (§10).

### 7.8 Quiz main page (owner)
Outside the slideshow, the owner's quiz page has:
- **Duplicate quiz:** a new draft in the same guild or any other guild where the user is a QM, with
  the same rounds, questions, extra award categories, custom channels, media and settings. Every
  lifecycle field (statuses, `released_at`, `answer_revealed_at`, `scores_published_at`, …) is reset.
  No signups, teams, Discord objects or scores are copied. Media is copied server-side in R2 as
  resumable steps and counts toward the new quiz's media cap.
- **Download as zip:** all quiz data (§11.1).
- **Delete quiz** (§11.4).
- **Discord sync status:** every `discord_objects` row in `error`, with a **Retry** button (ADR-023).

### 7.9 Extra awards
Turned on or off per quiz (`awards_enabled`, default on). When off, the award UI, slides and
scoreboard columns are hidden.
1. The owner creates award categories (e.g. "Best dressed", "Funniest team") at any time, separate from
   rounds.
2. The owner adds one or more entities to an award with one type-to-search picker. Results are in this
   order: **teams** (by name), **people** (the quiz's team members, matched case-insensitively on
   Discord username, display name and server nickname, shown with avatar, nickname, @username and
   team), and last **"Add '…' as a name without team"**. People can come from the same team or from
   different teams.
3. The owner gives each entity any points (negative and decimals allowed). Each entity is one `extra`
   score entry (§5.3).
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
     ships with the app (§14). Revealing sets `extra_awards.revealed_at`.

---
## 8. Scoring and score publishing

- Team total = sum of the team's score entries, plus `extra` entries of its people (current team
  before final publish, `frozen_team_id` after). The scoreboard always shows a **per-round
  breakdown**, one column **per extra award** (with the people who earned person points; guest names
  appear on the award, not in team totals), and the split into correct / funny / first / adjustment / extra.
- **First bonus** (`web` rounds only, set per round): when a round closes, the submitted sheets are
  ordered by `submitted_at` ascending. The team at rank *i* gets `first_bonus[i]` as a `first` entry.
  The default `{1}` gives 1 point to the first team only; `{3,2,1}` covers three; `{}` turns it off.
  Ties on equal timestamps (microsecond precision) are broken by sheet id and logged. For `discord`
  rounds the owner gives any bonus by hand.

**Score settings** (per quiz, two switches, three valid combinations):

| `score_timing` | `score_visibility` | Teams see during the quiz |
|----------------|--------------------|---------------------------|
| `end_only` (default) | (fixed to `own_only`, switch greyed out) | The scoreboard component, greyed out, with "Your quizmaster *QM name* is hiding the score on purpose." |
| `per_round` | `own_only` | Their own scores for rounds the owner has published. |
| `per_round` | `everyone` | All teams' scores for published rounds. |

- In `per_round` mode the owner publishes a round's scores, or an extra award's points, with a button
  (`scores_published_at`). This is independent of answer reveals and of award slides.
- **Final publish:** the owner presents the scoreboard at the end of the slideshow and publishes the
  final result (`final_published_at`). Person entries get their `frozen_team_id`. From then on, every
  confirmed participant (with or without a team) and the owner see every team's points and per-round
  breakdown, whatever the settings. The results are not visible to the rest of the server.
- The rule lives in `can_see_scores()` (§5.4) and has one pgTAP test per row of the table above,
  read as team A, team B, a non-participant and the owner.

---
## 9. Discord integration

The app talks to Discord through **REST only**, with the bot token on the server. It does not open
a gateway connection (ADR-004).

### 9.1 Calls

| Need | Endpoint |
|------|----------|
| QM check, membership check | `GET /guilds/{g}/members/{u}`, `GET /guilds/{g}/roles` |
| Bot still in guild | `GET /guilds/{g}` |
| Teammate picker | `GET /guilds/{g}/members/search?query=` (matches the start of username and server nickname; *Server Members* privileged intent) |
| Roles (participant, teams) | `POST/PATCH/DELETE /guilds/{g}/roles[/{r}]`, `PUT/DELETE /guilds/{g}/members/{u}/roles/{r}` |
| Category, channels, visibility | `POST /guilds/{g}/channels`, `GET/PATCH/DELETE /channels/{c}`, `PUT /channels/{c}/permissions/{id}` |
| Questions | `POST/PATCH/DELETE /channels/{c}/messages[/{m}]` |
| `discord` round submissions | `GET /channels/{c}/messages` (*Message Content* privileged intent) |
| Avatars for award slides | `GET /guilds/{g}/members/{u}` (`avatar` = server avatar, else `user.avatar`) |
| Owner DMs | `POST /users/@me/channels` then `POST /channels/{dm}/messages` |
| Slash commands (later) | HTTP interactions endpoint `POST /api/discord/interactions`, Ed25519-verified |

Every message the bot sends (also DMs) sets `allowed_mentions: {parse: []}`, so question text or team
names can never ping people.

Bot permissions: View Channels, Send Messages, Embed Links, Attach Files, Read Message History,
Manage Roles, Manage Channels, Connect, Speak. The bot can only grant permissions it has itself, so
it holds every permission that appears in the matrix of §7.4.
Privileged intents (developer portal): Server Members, Message Content. Both are free and need no
verification below 100 servers.

### 9.2 Sync, retries and rate limits (ADR-023)
- Every Discord side effect goes through one **Discord sync** module in `packages/discord`:
  1. The database change happens first (e.g. the round becomes `open`).
  2. Each Discord object to create is a `discord_objects` row (`pending`). One Discord call per step;
     the returned id is saved right after the call.
  3. A rerun **reconciles**: an object with an id is fetched first; 404 → recreated; one without an id
     is created. Messages are created with a `nonce` and `enforce_nonce` so that a retry after a
     timeout does not post twice.
  4. Failures set `status = error` and `last_error`. The UI shows "Discord not in sync" with Retry.
     The web side is never rolled back silently.
- **Bulk work is resumable and driven by the browser**: setup, release and posting run as a list of
  steps, one short server request each, with a progress bar. This keeps each request well inside
  Vercel's function time limit and survives a closed tab (the owner presses Retry).
- **Only known targets:** the app calls Discord only for guilds in `guilds` without `bot_removed_at`,
  and only with user ids from the session (membership checks) or from the quiz's own members.
- **Channel calls are guild-checked:** `/channels/...` URLs contain no guild, and the bot is in many
  guilds. Before any channel or message call (edit, delete, read messages), the client fetches the
  channel and checks that its `guild_id` is the quiz's guild. `discord_objects` is written only by
  sync code; the owner can read it, never write it. A pgTAP test covers the write rule.
- **Bot access survives a re-add:** every quiz channel also has a member overwrite for the bot's user
  id, which stays the same when the bot is removed and added back (its managed role gets a new id). A
  403 *Missing Access* on a stored channel is its own error state, repaired by re-applying overwrites.
- **Abuse limits:** Discord bans clients that send too many invalid requests (401/403/429) in a short
  time. The app rate limits Discord-triggering actions per user and per guild in Postgres
  (`rate_limits`), debounces teammate search, and caches negative answers.
- **Teammate search** requires a fresh positive membership row for the caller in that guild and an
  open signup form there, and returns at most 10 results.
- **Errors:** the client reads Discord's JSON error `code`. *Unknown Member* (a person not in the
  guild) is not the same as *Unknown Guild* or *Missing Access* (the bot is gone).
- **Rate limits:** one client per process honours `X-RateLimit-*` buckets and `retry_after` on 429.
  Sending is limited per channel (roughly 5 messages per 5 seconds), so posting 20 questions takes
  around 20 seconds. The UI shows progress instead of promising a time.
- A manual smoke script runs the setup and permission matrix against a real test guild before each
  release that touches Discord, because recorded HTTP responses cannot test Discord's permission rules.

---
## 10. Realtime (ADR-027)

- All live updates use **private Broadcast channels**. Who may join a topic is decided by RLS policies
  on `realtime.messages`. Postgres Changes is not used.
- Topics:
  - `quiz:{quiz_id}` (participants + owner): release, reveal, score publish;
  - `quiz:{quiz_id}:team:{team_id}` (team members + owner): draft saves, submit;
  - `quiz:{quiz_id}:presenter` (participants receive, only the owner sends): current slide.
- Only server code and the owner may **send**; team members only receive. Draft sync is sent by the
  server after a successful save RPC, not by the browser.
- The `realtime.messages` policies parse the topic exactly (`split_part`), so `quiz:{id}` never matches
  `quiz:{id}:team:{other}`. Public channels are turned off in the project's Realtime settings. A test
  checks that a team B member cannot join team A's topic.
- Payloads carry **ids and version numbers only**. Clients refetch the data through RLS, so a
  Broadcast message can never leak data the reader may not see.
- Capacity: the Supabase Free tier caps concurrent Realtime connections and messages per second
  (check the current numbers in epic 1). Each browser tab uses one connection with all its topics.
- **Fallback:** if Realtime refuses a connection (cap reached) or drops, the page polls the quiz state
  every 5 seconds until Realtime is back. The quiz works without Realtime, only slower.
- Draft saves are limited to one per second per user (in the save RPC), and draft broadcasts are
  coalesced.

---
## 11. Export, retention and media

### 11.1 Download as zip
- Button on the owner's quiz page (not in the slideshow). The zip contains: quiz settings, rounds,
  questions and answers (JSON + a readable HTML summary), question media, signups, teams, custom
  channels, extra awards, score entries with comments, answer sheets with their images, and the files
  and links of `discord` round posts, fetched from Discord at export time (only posts that still exist).
- The zip is built **in the browser** (streaming, e.g. `fflate`), file by file, from presigned R2 URLs.
- Discord files: a route takes only `(quiz_id, round_id)`, checks the caller owns the quiz, finds the
  channel through `discord_objects`, re-reads the messages (attachment URLs expire) and returns fresh
  attachment URLs on `cdn.discordapp.com` / `media.discordapp.net`. The browser downloads them. If
  Discord's CDN blocks browser downloads (CORS), the route streams each file with a size cap. Links in
  posts are written into the zip as text and never fetched (no open proxy).
- The HTML summary in the zip escapes all content.
- A finished download sets `quizzes.exported_at`. Only an export made after `finished_at` stops the
  retention notices. A zip made after the purge says that answers were purged.

### 11.2 Retention
- 30 days after `finished_at`, the purge deletes **answer sheets, answer images (R2 objects under the
  quiz's answer prefix) and signup answers, including preferred teammates**. `solution` media is kept. The quiz, questions, question media, teams, extra awards
  and score entries stay, so the quiz can be duplicated and the scores remain. It happens on day 30
  whether or not the quiz was exported.
- Before that, the bot DMs the quiz owner on days 2, 10, 20 and 29 unless the quiz has been exported.
  The daily job sends the highest notice that is due and not yet sent, so a missed day catches up. If
  a DM fails, the owner's quiz page shows a banner instead.
- The purge deletes rows first, then R2 objects, and can be rerun safely.

### 11.4 Deleting a quiz
- The owner can delete a quiz from its main page, after typing its title. It deletes everything of
  the quiz: rows (including `quiz_audit`), R2 objects under its prefix and, as sync steps, its Discord
  roles, channels and category.
- Quizzes of a guild that removed the bot (`bot_removed_at`) are deleted by the daily job after **90
  days**. The privacy notice says so.

### 11.3 Media storage: Cloudflare R2 (ADR-028)
- All uploaded media (question images and audio, answer images) is stored in one **private R2
  bucket**. R2 charges nothing for downloads, so a quiz night with many participants loading the
  same media costs nothing. Supabase Storage is not used.
- Object keys: `quiz/{quiz_id}/question/{question_id}/{uuid}.{ext}`,
  `quiz/{quiz_id}/solution/{question_id}/{uuid}.{ext}` and
  `quiz/{quiz_id}/answer/{round_id}/{team_id}/{uuid}.webp`. The server builds the whole key (uuid +
  extension from an allow-list) and takes the team from the caller, never from the request. The quiz
  prefix makes duplicate, export and purge prefix operations.
- **Access:** the browser never gets R2 credentials. A route handler checks access with the same SQL
  helpers as RLS (e.g. "is this question released, and is the caller a participant?"), then returns a
  short-lived **presigned URL** (GET for viewing, PUT with a fixed content type and size for upload).
  Objects are immutable (new upload = new key), so they get long cache headers.
- **Access is decided by the object itself:** a presign request names a `media_objects` id, and access
  is checked against that row's own quiz, scope, round and team, never against whatever row refers to
  it. Save and question RPCs refuse media ids that are not `ok` objects of the same quiz with the right
  scope (and round and team for answer images).
- **Upload verification** (ADR-028): presigning signs `Content-Type` and `Content-Length`, expires after
  5 minutes, writes to a `pending/` prefix and creates a `pending` `media_objects` row. After the PUT, a
  "complete" call reads the object's real size and first bytes (WebP/PNG/JPEG/MP3/OGG signatures). A
  match moves it to its final key and marks it `ok`; anything else deletes it. An R2 lifecycle rule
  deletes everything under `pending/` after one day, and the daily job deletes old `pending` rows.
  Pending objects count toward every cap and rate limit. Browser-side WebP conversion is a
  convenience, not a check.
- Presigned GET URLs point at R2's own endpoint, never a subdomain of the app, with
  `response-content-type` and `response-content-disposition` overrides, so an uploaded file can never
  run as a page of the app.
- `solution` media is served only after the question's answer is revealed.
- Limits: images WebP ≤ 2 MB, question audio ≤ 10 MB, **at most 100 MB of question media per quiz**,
  at most 10 answer images per sheet and 200 MB of answer media per quiz, uploads rate limited per
  user; video only as links.

---
## 12. Web security (ADR-030)
- **Content-Security-Policy** on every page: scripts only from the app (no `unsafe-inline`),
  `frame-src` only YouTube/Vimeo embed hosts, `img-src`/`media-src` only the app, R2 and Discord's CDN.
- **Links** from Discord posts, signup answers and question text are parsed with `new URL()`; only
  `https:` is rendered as a link, always with `rel="noopener noreferrer"`. Anything else is plain text.
- **Video embeds** are built from a video id parsed out of an allow-listed host (YouTube, Vimeo), never
  from the raw URL.
- **Markdown** (question text, descriptions) is rendered with raw HTML turned off. Names, nicknames and
  signup answers are always plain text.
- `CRON_SECRET` is compared in constant time.

---
## 13. Environments
- Local: Supabase CLI stack (Docker) + a local R2 stand-in (MinIO or a dev bucket).
- **Staging tracks `main`** (ADR-010): pull requests run all tests against the local stack in CI;
  merges to `main` migrate staging, then prod. Preview deploys use staging.
- CI checks that a Supabase project is not paused before migrating, and fails with a clear message if it is.
- Workflows never use `pull_request_target` with secrets (public repo: forks must not reach secrets).

---
## 14. Non-functional

| Concern | Target |
|---------|--------|
| Cost | 0 kr/month: Supabase Free, Vercel Hobby, Cloudflare R2 free tier, GitHub Actions (public repo). |
| Storage | R2 free tier (10 GB); limits in §11.3; answer media purged after 30 days. |
| Scale | Tens of teams per quiz, a few quizzes a week. No horizontal scaling work. |
| Latency | Release/reveal → visible on the web in < 2 s. Discord posting shows progress (≈ 1 s per question). |
| Privacy | The app stores the Discord id, username, display name and avatar, and signup answers (purged with the answers). Supabase Auth also stores the e-mail address, which the app never uses; it is deleted with the account. Discord round posts are never stored. Deleted accounts are anonymised (§5.5). A privacy notice names the data controller, what is stored, the zip export (data leaves the system with the owner) and the retention. |
| Security | RLS on every table; trusted Discord id (§3); `security_invoker` views; secrets only in server env; OAuth `state`, interactions signature and `CRON_SECRET` checked. |
| Licensed media | None ships with the app: sounds, images and fonts are CC0 / open-licensed or generated. |
| Language | English UI through an i18n library (`next-intl`), so more languages can be added without a rewrite. |
| Observability | Vercel function logs + Supabase logs; structured JSON logs with a request id. |

---
## 15. Open questions

None at the moment.

---
## 16. Possible future additions

- **Multiple quizmasters per quiz** (co-hosts): needs edit-race handling, e.g. optimistic version
  checks on quiz, question and score edits, and live presence in the editor.
- Slash commands (TASKS epic 12).
