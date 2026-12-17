# Sponda · THE HUB (§5g) — spec

The Hub is the home page after login: a one-screen summary of everything that matters today. Every tile is clickable, can be opened in a pop-up window (⤢) and opens its own section (→). All UI text in English.

Mockups: `mockups/12a`–`12e`. Clickable HTML: `mockups-html/hub.html` (`#news`, `#video`, `#assign`, `#edit`).

---

## 1. Layout (12a)

Page order, top to bottom:

1. App header (existing). Nav item **The Hub** active.
2. Title row: **THE HUB** (40 px, existing title style), date + "Good morning, {first name}". On the right: `All leagues ▾`, `All watchlists ▾` (global filters for every tile) and `⚙ Customise`.
3. **Morning brief** strip (§3).
4. **Form ticker** strip (§4).
5. Tile grid, 12 columns, 14 px gap. Default layout:

| Row | Tiles (column span) |
|---|---|
| 1 | Must-watch today (4) · News (4) · Highlights (4) |
| 2 | Contracts (3) · New reports (3) · Standings (3) · Team of the week (3) |
| 3 | Sponda spotted (5) · Watchlist activity (4) · Moves (3) |

Tile anatomy: title in the heading font, uppercase, 26 px; optional small mono subtitle; top-right icons ⤢ (expand) and → (open section); optional filter chip next to them; footer with a mono link and, for rotating tiles, carousel dots.

The **Must-watch today** tile is the highlighted one (paper background, dark text). All the others are dark panels.

## 2. Tiles

| Tile | Content | → opens |
|---|---|---|
| **Must-watch today** | §5 | Matches / calendar |
| **News** | Top story with B/W image, source pill, time, linked player chip. Rotates every 8 s through the top 5 (pause on hover). Filter chip `My leagues ▾`. Expanded view: §6. | News (expanded) |
| **Highlights** | Latest highlight video: B/W thumbnail, play button, "League · MDx · Home x–y Away", channel pill, duration. Rotates through the latest 4. Filter chip `{league} ▾`. **No "watchlist players" count on videos.** Expanded view: §7. | Highlights (expanded) |
| **Contracts** | Players of my leagues (global filter; watchlist players first, marked ☆; only them when a watchlist is chosen) whose contract ends in ≤ 12 months (date in **red**), plus renewals detected this week ("Renewed 06/2030", neutral). Header: "N expire ≤ 12 m · N renewed". | Player Database filtered by contract end |
| **New reports** | Latest 5 scout reports: player, club · position · scout · time, rating in the scale colour. Header: "N this week · N unread". | Reports & Analysis |
| **Standings** | Top 6 of the selected league. League tabs (my leagues) + `+` to add one. My club's row highlighted when "My club" is enabled later (hidden for now). | Clubs › league |
| **Team of the week** | Best XI of the last matchday (one league) or the last football week, Tuesday–Monday (several); postponed games don't bring back an old matchday. 4-3-3, black rating tags with the number in the scale colour (1–10), short name (`match_name`) under it. Next to the title: the week ("8–14 Dec") or "MDx". Subtitle: "{dates or Best of the week} · {league filter} · 1–10". | 11 Builder with that XI loaded |
| **Sponda spotted** | 3 big-number cards from The Lab insights (e.g. "3 players crossed 80 this week", "12 in their best form run", "21 free agents next window") with stacked faces; below, the saved Insight shortcuts as chips + `The Lab →`. Cards with no data are hidden. | The Lab › Insights |
| **Watchlist activity** | Last 4 `WatchlistEvent`s (rating, injury, move, status change…) with time and icon. | Watchlists |
| **Moves** | Moves detected this week (§6.13 of v3.8) with tier tags `T3 → T1`. | Clubs › Moves |

Empty state for any tile: one mono line ("No new reports this week") and the → link. Never show an empty table.

## 3. Morning brief

- One strip under the title: label "MORNING BRIEF · 07:30 · since yesterday", then up to **4 items** in one or two lines, separated by `/`, player surnames in bold.
- Generated **per user at 07:30 local time** (user timezone) from what happened since the previous brief, ranked:
  1. watchlist events: rating ≥ 8.0 or season best, injury, move, renewal, status change by a colleague;
  2. contracts entering the ≤ 12 m window;
  3. today: "N of your priority targets play today, N still unassigned" (from §5).
- Phase 1: **template-based text** (no AI needed). Phase 2 (optional): an LLM rewrites the items into smoother English, same facts only.
- **Listen · 1:05** button: text-to-speech of the same text (phase 2, behind a feature flag; hide the button until enabled).
- `✕` hides the brief until the next one. Each name links to the profile.

## 4. Form ticker

- Thin strip (42 px) under the brief: fixed label "● FORM · LAST 3 MD", then a scrolling list: `SURNAME  CLUB-CODE  8.4  ▲ 0.6`.
- **Delta** = average match rating (1–10) of the last 3 matchdays − average of the 3 before. Only players with ≥ 45' in at least 2 of the last 3.
- Shows the **top 10 risers and top 10 fallers** among players in my watchlists + my leagues (respects the global filters).
- Rating in the **scale colour**; arrows and delta **neutral**: ▲ in white, ▼ in grey. **No green/red** here (red is reserved for alerts).
- Slow marquee (≈ 60 s per loop), pauses on hover, static with `prefers-reduced-motion`. Click = open the profile.

## 5. Must-watch today (12a, 12d)

- Today's matches **ranked** by a watch score:
  `score = Σ targets playing (Priority = 3, other active statuses = 1) + league level (T1 = 3, T2 = 2, T3+ = 1) + 1 if both teams are in the top 6`.
  Weights stored in `OrgSettings`, editable later; defaults as above.
- #1 shown big: crests, "VS", "#1 · League · MDx · time · stadium", pill "◉ N targets · N priority", and the assignment chip if assigned.
- #2–#4 as rows: rank, time, "Home – Away · league code", "◉ N", and **Assign ▾** or the assigned scout chip (initials + mode).
- **Assign ▾** popover (12d): scouts of the organisation with today's load ("Busy · {match}", "1 match today · video", "Free", optional "lives in {city}" from the user profile), mode toggle **Video / Live**, button Assign.
- Creates a `MatchAssignment` and an entry in the scout's agenda; the scout gets a notification. Re-assign / unassign from the same popover.
- Footer: "Ranked by targets + match level · Calendar →".

## 6. News — sources, tagging, filters (12b)

**Ingestion** (background job every 15 min):
- Each `NewsSource` is RSS/Atom (preferred) or a page scraped politely (respect robots.txt, ≤ 1 request / 15 min per source, identify the user agent). See `SOURCES.md`.
- Store per item: title, short summary (the feed description or the first 1–2 sentences, **max ~300 chars**), image URL, URL, published time, source, original language. **Never store or show the full article** — always link out ("Open source ↗").
- **Language:** items in **English or Spanish are shown as they are, no translation** (list editable: `OrgSettings.news_keep_languages`, default `["en","es"]`). Items in any other language (German, French, Swedish, Italian…) are translated to English on ingestion (DeepL / Google Translate / LLM — developer's choice); store both, show the English one with a small mono tag next to the source, e.g. `FR → EN`; the original stays one click away.
- **Prefer the original-language source:** when a source publishes in Spanish (Liga F, Relevo, Marca…), use its Spanish site/feed, not an English edition.
- The app UI stays in English; only the news content can be in Spanish.
- De-duplicate by canonical URL and by near-identical titles within 24 h.

**Tagging (entity matching):**
- Match title + summary against the database: players (full name, short name, known aliases), clubs (name + `ClubAlias`: "Barça", "FCB", "OL Lyonnes", "Lyon"…), leagues.
- A club tag implies its league. Store tags with a confidence; tags below the threshold are not used for filtering.
- **Topic** by keywords in **English and Spanish** (e.g. transfer/fichaje, contract/renueva·contrato, injury/lesión·baja, national team/selección·convocatoria): Transfers, Contracts, Injuries, National teams, Other. Translated items are classified on the English text.
- Women's-football-only filter: drop items with no women's club/player/league match, or from a men's-only section.

**Expanded view (12b):**
- Filter rows: **Leagues** (`All my leagues` + one chip per league loaded in Sponda) · **Teams** (chips with ✕ + `+ Add team`) · topics (`All`, `My watchlists`, `Transfers`, `Contracts`, `Injuries`, `National teams`, with counts) · period (`Today ▾`).
- Item: B/W image, source pill, time · topic, `Open source ↗`, headline, summary, linked player chips, `☆ Save`.
- Right column: **Sources** with on/off switches, `+ Add source (RSS / URL)`; **Languages**: "Keep original" chips (EN, ES, +) and "Translate the rest to EN"; "Show only": Players in my watchlists, Women's football only.
- Filter choices are remembered per user (`UserViewPrefs`).

## 7. Highlights — channels, de-duplication, filters (12c)

**Ingestion:**
- Each league has **several YouTube channels in order of preference** (e.g. Liga F → Liga F official, then DAZN España). Stored in `VideoChannel` (`league_id`, `priority`, `enabled`).
- Poll each channel's free feed `https://www.youtube.com/feeds/videos.xml?channel_id=UC…` (no API quota). Use the YouTube Data API only to resolve a pasted URL/@handle to a channel ID and to read the duration.
- **Match the video to a match:** parse the title for two club names/aliases ("Barcelona vs Real Madrid | Highlights", "Le résumé de PSG / OL Lyonnes") + publish date within 3 days of a match in our data.
- Keep only `kind = highlights` by default (title keywords: highlights, resumen, résumé, sintesi, höjdpunkter, Zusammenfassung…). The `Highlights only ▾` menu can also show interviews / press conferences.
- **Mixed channels** (DAZN, CANAL+, Sky…): keep a video **only if** both teams match clubs of a league assigned to that channel. Everything else is ignored.
- **De-duplication:** if the same match has videos on two channels, show **only the one from the highest-priority channel**.
- Videos play in an in-app YouTube embed; if the embed is blocked (geo/rights), fall back to "Watch on YouTube ↗".
- **No player tagging on videos** (dropped on purpose).

**Expanded view (12c):** League and Team filter rows (same as News) · grid of videos (thumbnail B/W, play, duration, "League · MDx · time", "Home x–y Away", "▶ channel") · right column **Channels · in order of preference**, grouped by league, each with ↑↓ reorder and on/off switch, `+ Add channel (YouTube URL)` (asks which league), note "Same match on two channels → only the first one is shown."

## 8. Customise (12e)

- `⚙ Customise` turns on edit mode: bar "Customise · drag tiles to reorder, resize or hide them" with `Reset` and `Done`.
- Each tile: drag handle ⠿⠿, size `S / M / L` (3, 4–5, 6–8 columns), `Hide`. Hidden tiles stay visible at 35 % opacity with a `Show` button.
- `+ Add tile` slot for future tiles (Upcoming, Scout tasks, Alerts, Notes).
- Saved per user in `HubLayout`. `Reset` restores the default of §1.

## 9. Data model additions

- `NewsSource` (id, org_id, name, kind `rss|scrape`, url, language, enabled, sort_order, last_fetched_at, last_error)
- `NewsItem` (id, source_id, url unique, canonical_url, title, summary, title_en, summary_en, lang, image_url, published_at, topic, women_only bool)
- `NewsTag` (news_item_id, entity_type `player|club|league`, entity_id, confidence)
- `ClubAlias` (club_id, alias) · `PlayerAlias` (player_id, alias) — seed from existing names; editable in Admin
- `VideoChannel` (id, org_id, league_id, youtube_channel_id, name, url, priority, enabled, mixed bool)
- `VideoItem` (id, youtube_id unique, channel_id, title, published_at, duration_s, thumbnail_url, kind, league_id, home_club_id, away_club_id, match_id nullable, hidden_as_duplicate bool)
- `MatchAssignment` (id, match_id, scout_user_id, mode `video|live`, assigned_by, created_at, status `planned|done|cancelled`)
- `MorningBrief` (id, user_id, date, items json, text, audio_url nullable, dismissed_at)
- `HubLayout` (user_id, tiles json: key, order, size, hidden)
- `OrgSettings`: + `mustwatch_weights` json, + `news_keep_languages` (default `["en","es"]`)
- `User`: + `timezone`, + optional `base_city`

## 10. Acceptance criteria

- The Hub loads in < 1.5 s with cached tile data; each tile loads independently (skeleton, then content).
- Every tile: ⤢ opens a pop-up window (✕, Escape or a click outside closes it), → opens its section, clicking a player/club opens its page.
- Global `All leagues ▾` / `All watchlists ▾` filter every tile, the brief and the ticker.
- News: English and Spanish items shown untranslated; other languages appear in English with the `XX → EN` tag; League and Team filters work; no full article text stored.
- Highlights: one video per match (highest-priority channel); mixed channels only bring matches of their leagues; no watchlist-player count.
- Must-watch: ranking follows §5; Assign with Video/Live creates the assignment and notifies the scout.
- Brief generated at 07:30 user time; hidden with ✕ until the next day; max 4 items.
- Ticker: colours only on the rating; ▲ white, ▼ grey; pauses on hover; static with reduced motion.
- Customise: order, size and hidden state persist per user; Reset works.
- Colour rules unchanged: scale colours only on ratings; red only for contract ≤ 12 m and alerts (e.g. "Out").
