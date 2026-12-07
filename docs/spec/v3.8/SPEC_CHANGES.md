# SPEC changes · v3.7 + v3.8 (on top of the installed v3.6)

Only the **new** parts of the spec. Everything else is already built (v3.6 plus the developer's own improvements) and **must not be rebuilt or re-styled** to match older mockups.

Exception, two small global touches from v3.7:
- the nav item "Comparison" is renamed **The Lab**;
- page titles become 40 px uppercase (see DESIGN_CHANGES §8c).

## 5c0. Clubs & Leagues · Explore entry (world map) — v3.8

Mockups `7a_clubs_explore_world_map` and `7a2_clubs_explore_league`, HTML `mockups-html/clubs_map.html` (`#world`, `#league`).

- **Sub-tabs:** **Explore** (default) · **Tiers** (the v3.6 list for tagging leagues and clubs, now secondary) · **Moves**.
- **Breadcrumb bar**, always on top: World › Continent › Country › League › Club, plus search (country, league or club).
- **World view:**
  - **Left:** country list with flags, number of leagues and clubs, and continent chips.
  - **Centre:** dot-matrix world map (Mono greys). One circle per country with data, sized by number of clubs. The selected country is filled in paper. Zoom with scroll; World / Europe / Americas presets.
  - **Right:** the selected country with its leagues (name + league tier, clubs, avg ovr) and the crests of all clubs, plus "Open <league> →".
- **League view:**
  - The breadcrumb stays.
  - **Left column:** mini map, switch league within the country, other countries. The user never has to go back to the map.
  - **Main:** league header (flag, name, tier, clubs, players, avg ovr, season) with sub-views Clubs · Players · Moves · Leaders, then **club cards** (crest, name, club tier, squad value, top player, avg ovr in scale colour). A click opens the club page, which keeps the same breadcrumb and left column.
- **Map implementation:** use a real world map (e.g. d3-geo + Natural Earth / world-atlas TopoJSON) rendered as greys or dots; `worlddots.js` in the mockups is only a drawing aid. The same map component is reused in Replace ("Where they play") and Insights ("Where they are").



## 5d. S7 — The Lab (replaces "Comparison") — v3.7

The top-level tab **Comparison** is renamed **The Lab**. The old comparison becomes the *Compare* view inside it. Mockups `10a`–`10h` and `mockups-html/lab.html` (`#explore`, `#bars`, `#gk`, `#rankings`, `#insights`, `#compare`, `#replace`, `#stepup`).

**Principle: simple enough to use without training.** Everything works with clicks, sliders and fill-in-the-blank sentences. No formulas and no setup are needed. Every view opens with a useful preset; advanced options sit behind a button. Every chart has one short line under it saying how to read it. All UI text is in English.

**Shared layout (all views):**
- **View tabs:** compact buttons with a small icon and an uppercase label: Explore · Rankings · Insights · Compare (n) · Replace · Step-up · My boards (n). The active one is boxed in paper. The one-line description shows only as a tooltip.
- **Filter bar** (one line, above the content). It holds pills: Position ▾ · Leagues ▾ (with league tier) · Age ▾ · Min. minutes ▾ · active metric filters (e.g. "xG /90 ≥ P80 ✕", "Contract ≤ 12 m ✕") · "+ Filter". On the right sit the count "34 / 1,284 players", **Display ▾** and Reset.
  - **Numeric filters are sliders** (single or range) with a small histogram of the population behind the track, so the user sees where the players are while dragging. Values can also be typed. Tier filters are clickable tier squares.
  - **Display ▾** is a popover with toggles: Photos · Crests · Flags · Overall · Names on chart · Values · League avg · Watchlist highlight · Density (compact / comfortable). The choice is saved per user and per board.
- **Compare tray** (bottom): clicking a dot, bar or row in any view adds that player, up to 4. "Compare n →" opens Compare.
- **Board selector** (top right): "Board: Creative 10s · Liga F ▾ · Save board · Share".

**Views:**
1. **Explore (`10a`, `10b`, `10c`)**
   - One big chart whose type switches between Scatter, Bars, Heatmap and Beeswarm.
   - **Scatter:** X, Y, Colour (default Overall, scale colours) and Size (e.g. minutes or shots faced) can be **any metric**. League-average lines split the chart into 4 named quadrants. Players outside the filters show as grey dots. Labels show for the top players and the selected ones. Lasso and zoom are available.
   - **Presets** (one click): GK shot-stopping (Save % vs goals prevented /90 = PSxG − GA), GK sweeper, GK distribution, CB aerial vs ground duels, FB progression vs crosses, CM ball-winning vs progression, 10 creation, 9 finishing.
   - **Right list:** "Top matches" ranked on the chart metrics.
   - **Bars:** ranking of one metric with photo, crest, name and overall. Bars use scale colours and a dashed line marks the league average. A side panel shows the distribution of the metric (selected player marked) and the average by league.
2. **Rankings (`10d`):** heat table with percentiles vs position, coloured with the scale. Every header sorts, and a cell opens the metric drawer (§8a). Columns can be added and reordered. Switch between percentile, per 90 and totals.
3. **Insights (`10e`, v3.8):** visual first, little text.
   - **Shortcuts row:** compact buttons (44 px) with icon + name + count. Defaults: Wonderkids (U20, top 10 % for age) · Best GK · Emerging (biggest rating rise in 6 months) · Hidden gems (T4–T7 clubs playing like T1) · Free next window · Long-range (shots from outside the box).
   - Each shortcut is a **saved question**, not a fixed label. Users can edit, hide, reorder and create them ("+ New shortcut"). The description shows as a tooltip.
   - **Show only shortcuts our data can answer:** if a metric is missing, the shortcut does not appear (e.g. no set-piece shortcut while there is no set-piece data).
   - **"Free next window":** the contract ends before the **next main transfer window of the player's league**. Each league has a `transfer_window` (summer / winter / calendar-year season) set in Clubs & Leagues.
   - **Result of a shortcut:**
     - player cards (B/W photo, name in Big Shoulders, flag, age, crest, chrome overall, club), switchable to Table / Scatter;
     - a **"Where they are"** world map with a count per country;
     - **"Sponda spotted"**: 3 auto patterns, each one big number + one short line.
   - **Build your own question:** the sentence builder of v3.7 stays, collapsed in a bar at the bottom.
   - **No "potential" value for now** (phase 2).
4. **Compare (`10f`):** up to 4 player cards (B/W photo, crest, chrome overall, similarity % vs the reference). Below:
   - a **radar** that distinguishes players by line style (solid / dashed / grey), with the position average dotted;
   - a **metric-by-metric** panel whose chart type can be switched (v3.8): **Bars · Columns (vertical bars) · Heat table · Dots**, in percentile or per 90. The best value of each row is in bold. The radar can also switch to Bars or Pizza;
   - "Add to report".
5. **Replace (`10g`):** like-for-like finder.
   - The reference player (e.g. a player who is leaving) plus "style to keep" chips with weights.
   - **Filters are editable (v3.8):** each filter has ✕ to remove it, and "+ Add filter" adds any metric, nationality, league, foot, height and so on. Defaults: Similarity ≥, Age range, Contract left ≤, Market value ≤, Min. minutes, Club tier squares. Numeric filters are sliders with a histogram.
   - **"Where they play" map (v3.8):** candidates as dots on the world map; a click opens the player.
   - **Result table:** age, contract (red ≤ 12 m), value, style bars per trait, **Similar %** and **Step-up %** (from view 6).
   - 3 conclusion cards: best match, cheapest good option, where to look.
   - Similarity = cosine similarity of percentile vectors of the position metric set, weighted by the chosen traits.
6. **Step-up (`10h`, v3.8: simplified, low noise):**
   - **Question:** "Will [player] succeed at [destination]?". The destination is **any club, or a league + tier**. "Use my club" is **not shown for now**: users try different clubs.
   - **Answer panel:** chance % (scale colour, very large) + label (Likely ≥ 70 · Possible 50–69 · Unlikely < 50), one sentence ("28 of 41 players with her profile who made a similar jump did well in their first season"), and one bar of 41 squares (filled = did well). Link "See the 41 moves →" opens the past cases.
   - **Why panel:** at most 3 reasons ("+" green, "−" red), in plain words, plus "Better fits for her right now": the top 3 destinations with chance bars.
   - Nothing else on the screen.
   - **Model:** comparable moves = same position group, similar tier jump (league and club), similar age band, similar percentile profile (cosine ≥ 0.8). Chance = shrunk success rate (pair → tier jump → global, k = 5). Below 10 comparable moves, show "Low sample".
   - **Success** = ≥ 900' and avg rating ≥ 6.5 in the first season (the developer's existing 1–10 rating for all sources).
7. **My boards** (not drawn): any view plus its filters and display options saved as a board.
   - A board can hold **several panels on one page** (Power-BI style: e.g. a scatter + bars + a ranking), laid out on a 12-column grid.
   - Boards can be shared with the team (view / edit) and opened from the board selector.
   - Optional **alert**: notify when a new player enters a board's filter or quadrant. This feeds the Watchlist alerts.

## 5e. S8 — Watchlists — v3.7

Mockups `11a`–`11d` and `mockups-html/watchlist.html` (`#list`, `#preview`, `#board`), `mockups-html/add_to_watchlist.html`. Keep it **clean**: few columns, actions on hover, alerts behind the bell.

- **Several watchlists per user.** The left column lists them as plain rows (name + count + red dot for unread alerts), with a "Shared with me" section under them. A list can be private or shared (view / edit) with team members. Drag a player onto a list to add her.
- **List header:** name, one mono line (players · shared with · updated), bell with alert count (opens alerts popover), Share, Open in The Lab, ⋯ (rename, duplicate, export, delete), + Add player.
- **Status filter:** a segmented control All · <statuses> with counts. Search. View switch **Table · Board · Pitch**.
- **Table (`11a`):**
  - **Columns:** player (B/W avatar, name, crest + club), Pos, Age, Ovr (scale), Form (last 5, scale), Contract (red ≤ 12 m), Report (chrome stars of the latest report), Status (dot + name), one alert icon (↑ green / ! red / ● new report; tooltip explains).
  - Discarded rows are faded.
  - Row hover shows: change status, compare, remove. Rows can be reordered by dragging.
- **Quick view (`11b`):** clicking a row opens a right drawer.
  - Photo, club + tier, contract, chrome overall, and a status selector.
  - 3 key numbers (scale colours) and the latest report.
  - **Team notes** (with @mentions) and **history** (added by, status changes, next match).
  - Buttons: Open profile · + Scout next match · Compare · Remove.
- **Board (`11c`):** one column per status, with cards that can be dragged between columns.
- **Pitch** (not drawn): the list's players placed on a pitch by position, same style as the 11 Builder.
- **Add to watchlist from anywhere (`11d`):** the ☆ button (profile, Database, The Lab, similar players, Replace) opens a popover. It has checkboxes for every list (a player can be in several) plus "+ New watchlist", a status, an optional note and Save.
- **Alerts** (per list, rules editable): rating ≥ 8 in a match, contract ≤ 12 m, injury, new report, player enters a board. Alerts show in the bell, as a dot on the list, and in the quick view history.
- **Next matches** of watched players are reachable from the bell / ⋯ and from Matches, with "+ Scout".

## 5f. S9 — Settings additions — v3.7

- **Appearance · scale colours (per organisation):** the 5 scale colours (90+, 80–89, 72–79, 60–71, < 60) are editable. They default to Mono (#7369F0, #6EE891, #55B862, #F4C35C, #FFFFFF).
  - Presets plus a custom picker per band, and "Reset to default".
  - Applies everywhere: numbers, bars, heat tables and charts.
  - **Red #D21F12 is reserved** for alerts (contracts, cons, weaknesses) and cannot be chosen.
  - Warn when two colours are too close to tell apart (ΔE < 15) or have too little contrast on the dark background (< 3:1).
- **Watchlist statuses (per organisation):** a list of statuses with name (free text), colour (from a closed palette: greys + scale colours, no red), order, "default for new players" and "counts as discarded" (faded).
  - Defaults: Priority · Monitoring · Contacting · Discarded.
  - Renaming keeps the players. Deleting asks where to move its players.
  - The order drives the segmented filter and the Board columns.
- **My club (later):** keep the field optional and hidden for now. Users are not tied to one club yet; Step-up asks for the destination every time.




### 6.13 Automatic move detection — v3.7, revised v3.8 (overrides §6.11 where different)

**A. Moves are detected automatically from each player's club history.**
- **Source:** the player–club–league history per season (and per date inside a season when available), keyed by player id + club id + league id.
- **Main club of a season** = the **club** where she played the most minutes. **National-team matches never count** (any team flagged as national team, at any age level), and neither do the reserve, B or youth teams of the same club. A move is created when the main club of season N differs from the main club of season N−1, for every pair of consecutive seasons **since our data starts** (e.g. 2025/26 → 2026/27). Example: Valencia (Primera Federación, L2) 2025/26 → PSG (Première Ligue, L1) 2026/27. A mid-season change is a move dated at the first appearance for the new club.
- **Tier snapshots:** every move stores the league tier and club tier of *both* clubs **as they were in that season**. Keep a `TierHistory` per club and per league; changing a tier today does not rewrite past moves.
- **Loans** are typed `loan` (from provider flags or a return to the parent club the next season). Moves can include or exclude loans (the Moves filter already exists).
- **Untagged** clubs or leagues: store the move as `untagged`. When an admin sets the tier, recompute the move's jump automatically.
- **Backfill:** on install, run the detection over all existing history (all seasons available), then run it after every data import. It is idempotent: the same player + season + clubs never creates a duplicate.
- **Review list (admin, optional):** Clubs → Moves → "Detected moves" lets an admin fix the type or ignore a wrong move (bad source data). Nothing needs manual work by default.
- The squad-snapshot diff of §6.11 remains a fallback for players without history.

**B. Outcome of a move.** The move is evaluated at the end of the first season at the new club: **success = ≥ 900' and season average match rating ≥ 6.5** (1–10 scale, see C). Until then the status is `in progress`. With no rating data at the destination the status is `no data`, and the move is excluded from the percentages.

**C. Rating scale:** the developer has already converted Wyscout scores to the same 1–10 format as Opta. **Keep the existing implementation; nothing to build here** (v3.8 drops the conversion described in v3.7).



## Data model additions (v3.7 + v3.8)

**v3.7 entities:**
- `Watchlist` (id, org_id, owner_id, name, description, visibility private|shared, created_at, updated_at)
- `WatchlistMember` (watchlist_id, user_id, role view|edit)
- `WatchlistItem` (watchlist_id, player_id, status_id, position_order, added_by, added_at)
- `WatchlistStatus` (id, org_id, name, color, order, is_default, is_discarded)
- `WatchlistNote` (item_id, user_id, text, mentions[], created_at)
- `WatchlistEvent` (item_id, type added|status|note|alert, payload, created_at)
- `AlertRule` (watchlist_id | board_id, type, threshold, active)
- `Board` (id, org_id, owner_id, name, view, filters_json, display_json, panels_json, visibility)
- `OrgSettings` (org_id, scale_colors[5], my_club_id)
- `TierHistory` (entity club|league, entity_id, season, tier, set_by, set_at)
- `Move` (+ source opta|wyscout|mixed, type permanent|loan|free|return|unknown, status in_progress|success|fail|no_data|ignored, from/to tiers at that season, detected_by history|squad_diff)
- `MatchRating` (+ rating_source opta|wyscout_converted, raw_score, percentile, low_sample)
- `Club.short_name` (from v3.3)
- `League.transfer_window` (summer | winter | calendar) and `League.window_months` (v3.8)
- `InsightShortcut` (id, org_id, owner_id, name, icon, question_json, order, hidden) (v3.8)
- `UserViewPrefs` (user_id, view_key, display_json) — e.g. 11 Builder `n1` and `top10` keep separate display settings (v3.8)



## Acceptance criteria (v3.7 + v3.8)

- [ ] (v3.7) Top nav shows **The Lab** instead of Comparison; the old comparison works as the Compare view inside it.
- [ ] (v3.7) The Lab: filter bar with slider filters (histogram behind), Display popover, compare tray, 7 views as in §5d; any metric on any axis; presets; boards can be saved and shared.
- [ ] (v3.7) Step-up shows chance %, comparable moves count, factors, best destinations and past cases; "Use my club" uses Settings → My club.
- [ ] (v3.7) Watchlists: several lists, sharing, editable statuses, Table / Board views, quick view drawer with notes and history, add-to-watchlist popover from every ☆, alerts.
- [ ] (v3.7) Settings: scale colours editable per organisation (red reserved), watchlist statuses editable, My club.
- [ ] (v3.7) Moves are created automatically from club history (main club by minutes, tier snapshots per season, loans typed, untagged recomputed, backfill run once, no duplicates).
- [ ] (v3.7, revised v3.8) The rating conversion is the developer's existing one; the success rule stays ≥ 900' and ≥ 6.5.
- [ ] (v3.8) Clubs & Leagues opens on the world map with breadcrumb drill-down; Tiers is a sub-tab.
- [ ] (v3.8) Insights shortcuts are editable saved questions, hidden when data is missing; "Free next window" uses each league's window; no potential value.
- [ ] (v3.8) Compare chart type switch; Replace filters add/remove + map; Step-up shows only answer, why and better fits.
- [ ] (v3.8) Moves: national-team, reserve and youth teams never create a move; every consecutive season pair since the data starts is checked.
- [ ] (v3.8) 11 Builder: display settings saved per view (Nº1 vs Top 10); Top 10 names in Big Shoulders 18 px; black position tags; no colour lines under photo/score; panel can be hidden to a thin rail.
