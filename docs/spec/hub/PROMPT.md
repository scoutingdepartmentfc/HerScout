# Prompt for Claude Code — Sponda update: THE HUB

Paste everything below into Claude Code.

---

v3.6 is installed, plus the developer's own improvements, and the v3.6 → v3.8 update (The Lab, Watchlists, Settings, Clubs map, 11 Builder, move detection) is applied or in progress. This folder adds **one new screen: The Hub** (the home page after login). Add the folder to the project's spec folder **next to** the existing files. Do not replace `SPEC.md` or `DESIGN_MONO.md`.

**Important — do not rebuild what exists:**
- The Hub only **reads** from existing features (watchlists, reports, matches, standings, ratings, moves, The Lab insights, 11 Builder). Do not change those screens; at most add the small queries or endpoints the tiles need.
- `mockups-html/mono.css`, `mono.js.txt` and `hero.css` are **reference only**. Do not overwrite the app's styles. Use the app's existing components and tokens. (`mono.js.txt` is `mono.js` renamed so Gmail lets it through; rename it back to open `hub.html` locally.)
- The images in the mockups are placeholders. The real app shows each article's or video's own image in black and white (CSS `grayscale(1)`).
- If anything here conflicts with something the developer already built, ask me first.

**Files:**
- `SPEC_HUB.md`: §5g The Hub, covering layout, tiles, Morning brief, Form ticker, Must-watch today, News, Highlights, Customise, data model and acceptance criteria.
- `SOURCES.md`: the starting list of news feeds and YouTube channels per league. Items marked 🔎 must be checked once before seeding.
- `mockups/`:
  - `12a`: main;
  - `12b`: News expanded;
  - `12c`: Highlights expanded;
  - `12d`: Assign scout;
  - `12e`: Customise.
- `mockups-html/hub.html`: views `#news`, `#video`, `#assign` and `#edit`.

**Step 0 — audit first, no code:**
1. Read `SPEC_HUB.md` and `SOURCES.md`, and look at the mockups.
2. Inspect the codebase. List:
   - what each tile can already read (watchlist events, reports, matches with today's fixtures, standings, per-match ratings 1–10, moves, Lab insights, contract end dates);
   - what is missing;
   - whether there is a background job runner (needed for feeds, the brief and translation);
   - whether users have a timezone.
3. Propose:
   - the translation service (DeepL, Google or an LLM) and the cost estimate;
   - how to call the YouTube Data API (one key; only for handle → channel ID and durations).
4. Propose a step-by-step plan and **wait for my OK**.

**Then, one commit per step:**

1. **Data model** (§9): `NewsSource`, `NewsItem`, `NewsTag`, `ClubAlias`, `PlayerAlias`, `VideoChannel`, `VideoItem`, `MatchAssignment`, `MorningBrief`, `HubLayout`, `OrgSettings.mustwatch_weights`, `User.timezone` / `base_city`. Seed the aliases from existing club and player names.
2. **Hub page + static tiles** (§1–2): grid, tile component (⤢ expand / → open / filter chip / footer / dots), global `All leagues` / `All watchlists` filters. Build these tiles from existing data first: Contracts, New reports, Standings, Team of the week, Sponda spotted, Watchlist activity, Moves. Add empty states. Make The Hub the landing page after login.
3. **Must-watch today + assignments** (§5): watch score, the #1 big card plus rows, the Assign popover (scouts, today's load, **Video / Live**), `MatchAssignment`, an agenda entry and a notification for the scout.
4. **Form ticker** (§4): delta = average of the last 3 matchdays − average of the 3 before, top 10 risers and fallers, neutral arrows, marquee with pause on hover and reduced motion.
5. **News pipeline** (§6):
   - ingestion job (RSS + polite scraping), de-duplication;
   - **English and Spanish shown untranslated**; other languages translated to English with the `XX → EN` tag (Languages panel; `news_keep_languages`);
   - for Spanish sources use the Spanish site, not an English edition;
   - entity tagging (players, clubs via aliases, leagues) and topic classification;
   - the tile and the expanded view with **League / Team / topic filters** and the Sources panel.
   - Seed the sources from `SOURCES.md` (check the 🔎 items).
   - Never store full article text.
6. **Highlights pipeline** (§7):
   - **several channels per league in order of preference**;
   - polling of the channel feeds;
   - title → match matching; highlights-only filter;
   - mixed-channel rule; **one video per match** (highest-priority channel);
   - in-app embed with a YouTube fallback;
   - the tile and the expanded view with League / Team filters and the Channels panel (reorder, on/off, add by URL).
   - Seed the channels from `SOURCES.md`.
   - No player tagging on videos.
7. **Morning brief** (§3): template-based, generated at 07:30 in the user's timezone, max 4 items, names linked, ✕ hides it until tomorrow. Hide the `Listen` button behind a feature flag (TTS comes later).
8. **Customise** (§8): drag to reorder, S/M/L, Hide/Show, Reset; saved in `HubLayout`.
9. **Tests and acceptance** (§10). Then send me a short report:
   - which sources and channels were seeded and which 🔎 items failed;
   - the translation cost per month.

**Later (not now):** the TTS audio for the brief; LLM rewriting of the brief; "My club" highlighting in Standings.
