# Sponda · v3.9 — spec

Changes on top of the installed version (v3.6, the v3.8 items already applied, and the developer's own work). Change only what each item says; do not restyle anything else.

Mockups: `mockups/13a`–`13h` (new) and `9c`–`9f` (11 Builder, from v3.8, still pending).
Clickable HTML: `mockups-html/v39.html` with the views `#dbB`, `#dbB2`, `#club`, `#lab`, `#question4`, `#add`, `#radar4`, `#cmp`. Other views in that file are discarded drafts; ignore them.

Colour rules unchanged: scale colours only on scores (#7369F0 90+, #6EE891 80–89, #55B862 72–79, #F4C35C 60–71, #FFFFFF < 60); red #D21F12 only for alerts (contract ≤ 12 m, expired, injuries); photos B/W; flags in colour.

---

## 1. Scoring: League and World

Every 0–100 score stays what it is today: the percentile **inside her own league** = **League** score. We add a second score, **World**, that weighs the level of the league.

### 1A. Percentile fixes (League score)

1. Best player in the pool = **100**, last = **0**: `pct = 100 × (n − rank) / (n − 1)`; ties share the higher value. Today the leader of Goals /90 in Primera División (1.49) shows 98.
2. Show the league **median** (`Med`) instead of the mean (`Ø`) wherever a reference value is shown (drawer, positional stats, radar). A few very high values pull the mean up, so "below average but P54" confuses users.
3. Minimum sample: ≥ 450′ to enter the pool. If fewer than 20 players at that position, widen to the position group (ST → all forwards) and say so in the drawer subtitle.

### 1B. World score

- **League strength coefficient** per competition, 0–1, strongest = 1.00. Start values from the tiers: **T1 1.00 · T2 0.88 · T3 0.78 · T4 0.70 · T5 0.62 · T6 0.55 · T7 0.48** (agreed). Editable in Administration › Leagues.
- Once per season, calibrate with move-detection data (players who changed league: per-90 output before vs after). Store the suggested coefficient next to the current one; an admin approves it.
- World metric value: volume metrics (per 90) `value × coefficient`; percentage metrics `world_median + (value − world_median) × coefficient`.
- World percentile: rank the adjusted values among all players at that position in all loaded leagues (same 450′ minimum, same formula as 1A).
- World OVR: same weights and formula as the current OVR, on the world percentiles.
- Store `ovr_league`, `ovr_world`, and per metric `pct_league`, `pct_world`. Recompute after every import.

### 1C. Display

- **One switch `League | World | Both`**, default **League** (same as today). Next to the scoring legend at the top right of Player Database, and in the profile filter row. Saved per user; applies to the whole app.
- **Profile hero:** `Both` = two numbers side by side, `95 LEAGUE · CAM` | `79 WORLD · CAM`, same size, thin rule between. `League` or `World` = one big number; under it a small mono line with the other (`WORLD 79`), click flips the switch.
- **Tables (Player Database, Clubs squad):** `Both` = two narrow columns `LGE` and `WLD`, each sortable. `League` or `World` = one column `OVR · LEAGUE` / `OVR · WORLD`, the other on hover.
- **Min score filter** works on the visible score; in `Both`, a small `League | World` selector inside the filter.
- **Compact places** (11 Builder, The Hub, Lab cards, watchlists): `Both` = `95 / 79`; otherwise one number.
- **Positional stats and radar:** one percentile per bar. They follow the switch; in `Both` they show League with a `League | All leagues (adj.)` toggle in the panel header (that panel only).
- **Tooltip on every score:** "95 League · better than almost every Liga MX player in her position. 79 World · same stats, but Liga MX counts ×0.72 of the strongest league."
- **League coefficient visible:** in the profile hero next to the league name, mono tag `×0.72`, tooltip "League strength used by the World score".

## 2. Player Database (13a, 13b)

- **Filters move to one bar above the list** (the left panel goes away). The list always uses the full width.
- Bar: search (player, club or league) · `Position` · `Level` · `League` · `Club` · `Nationality` · `Contract` · `Age` · `Value` · `Min.` · `+ Filter` (goals, assists, foot, height…) · `Reset`. Active pills get a white border and show their value.
- **Position:** keep the developer's existing **pitch picker** (click positions on the pitch). It now opens from the Position pill as a popover (13b); the pill shows the selection ("CAM, LW, RW").
- **Level:** L1–L5 multi-select, replaces "Division / Tier".
- **Nationality:** multi-select with flags and search.
- **Contract:** `Expired · ≤ 6 m · ≤ 12 m · ≤ 24 m · > 24 m`, or "before a date", plus "include no data" (13a).
- Each pill opens a small popover with Apply; Reset clears all.
- **Rows:** B/W photo 42 px; name uppercase + flag + nationality; 3M trend; age; position code + role; **club crest bigger (30×36)** with club name and, below, league + level tag (`L1`); score column(s) per §1C; value; contract (date + months left, red ≤ 12 m / Expired); MP; Min; Gls; form bars; ☆ and →.

## 3. Clubs › club squad (13c)

- The squad list uses **exactly the same row component and columns as Player Database** (B/W photos, same info, **Club column kept**), grouped by position.
- Header stats: Squad · Avg age · Avg LGE · Avg WLD · Squad value · Contracts ≤ 12 m (red).
- The League | World | Both switch sits on the tab row.

## 4. The Lab · Explore, Rankings, Insights shortcuts (13d)

- **Explore presets = tactical roles** we already use (Classic 10, Second striker, False 9, Inverted winger, Box-to-box…). Remove with ✕; `+ Add role` opens the list grouped GK / DEF / MID / ATT. Each role sets the scatter's X / Y / colour (e.g. Classic 10 → Key passes /90 × xA /90); the user can still change the axes. Saved per user.
- **Rankings:** add a **Position** column right after the player (code + role).
- **Insights shortcuts:** each shortcut gets a `⋯` menu: **Edit question** (reopens §5 with its values) · Duplicate · Hide from the bar · Reorder · **Delete** (red, with confirm).

## 5. Insights · Ask a question (13e)

Replaces "Build your own question", in the **same place: the collapsible panel at the bottom of Insights**. Nothing else in Insights changes.

- **Recent:** a row with the last 4 questions (the last one marked "↻ Last"), each with its time; click = run it again. `All history ▾` lists every question asked (per user, newest first, with result count; delete one / clear all).
- **Text box:** the user writes in plain words. Recognised keywords are underlined while typing. An autocomplete dropdown shows the keywords that match what is being typed, each with its meaning ("free agent — Contract ends this season").
- **"Sponda understood":** each recognised keyword becomes an editable pill (`Age Under 23 ▾ ✕`, `Position Midfielders ▾ ✕`…). Unused ones stay as dashed pills (`How good Any ▾`, `Nationality Any ▾`, `+ More`). Text and pills stay in sync.
- **Plain-words summary** + result count, then `Show players` and `Save as shortcut`.
- **"Keywords you can use":** always visible below (and the only thing shown when the box is empty), grouped: Who · Age · Stands out in · How good · Where · Market. Click one to add it.
- **Keyword → filter mapping** (store as a table, editable by admin):
    - How good: elite = 90+, very good = 80–89, good = 72–79 (League score by default; "world-class" = World 90+).
    - Stands out in: scores a lot → top 20 % of her league in goals /90 and xG /90; creative → xA, key passes; passer → progressive passes, pass %; dribbler → dribbles; defender → duels won, interceptions; aerial → aerial duels won; shot-stopper → save %, goals prevented.
    - Market: free agent = contract ends this season; free next window = before the next window (`League.transfer_window`); contract ending = ≤ 12 m; cheap = value < €100k.
    - Where: top leagues = L1; L1–L2; country; league; club.
    - Age: young = under 23; under 21; under 19; experienced = 28+.
- Parsing: keyword matching (English, plus Spanish synonyms) is enough; an LLM is optional later. Unknown words are ignored, never guessed.

## 6. Compare (13f, 13g, 13h)

- **Add player** modal in the current Mono style (no blue): optional name search; filters Position (All, GK, DEF, MID, ATT) · Level · League · Club · Nationality · Age · Similar to; columns Player (photo, flag, age) · Club (crest, league, level) · Pos · LGE · Similar % · `+ Add`. Players already added are dimmed with "Added ✓".
- **Metrics:** start from a **template per position — GK, CB, LB/RB, CDM, CM, CAM, LW/RW, ST**; remove metrics with ✕, `+ Metric` to add; `Reset to template`; save as "My template".
- **Radar · Overlay (13g):** **all lines the same style** (thin grey). Each line carries the player's **B/W photo pinned to her strongest metric**, with a short connector. Click a photo or a name: her line turns white and thick with her values at every point; her photo grows with a white ring. Hovering a grey line shows a label with photo + name.
- **Side by side replaces Pizza (13h):** one small radar per player, same metrics, abbreviated labels with the value at each tip, name + photo below.
- **Bars (13h):** every bar carries the player's photo + surname at the left and the value at the right.

## 7. 11 Builder (from v3.8 — not yet applied) (9c–9f)

The developer has added his own work to the 11 Builder: **audit it first and keep it**. Apply only:

- **Display settings per view:** the Display block has two tabs, Nº1 view and Top 10 view; each keeps its own toggles (Crest, Details, Photo, Flag, Stats), saved per user (`UserViewPrefs`). Turning photos off in Top 10 never changes Nº1.
- **Top 10 box:** black position tag (#050505, white mono 11 px, 1 px #3A3A38 inner border) + ↻ + (muted), then 5 rows of 36 px: rank (mono 11 px dim) · crest 18 px or B/W photo 24 px · **name in Big Shoulders 18 px uppercase** · score in Unbounded 17 px scale colour. With Details on, a second line with club · age (row 44 px).
- **No colour lines or bars under the photo or the score**; the number carries the colour.
- **Side panel:** mono labels, segmented controls boxed with the active one in paper (no green fills), switches for display, select for Pick by, My 11 as Save · Saved n · New · ⋯. **"Hide ⟩"** collapses it to a 52 px rail with icons and the pitch takes the full width.
- Scores in the 11 Builder follow the League | World | Both switch (§1C, compact places).

## 8. Data model additions

- `League.strength_coef` (decimal, default from tier), `League.strength_coef_suggested`, `League.coef_updated_at`
- Player season stats: `ovr_league`, `ovr_world`; per metric `pct_league`, `pct_world`
- `UserViewPrefs`: + `score_mode` (`league|world|both`), Explore role presets, Compare "My template"
- `RolePreset` (role, x_metric, y_metric, colour_metric)
- `MetricTemplate` (position, metrics[], owner nullable = default)
- `QuestionHistory` (user_id, text, parsed_json, result_count, created_at)
- `KeywordMap` (keyword, synonyms[], group, filter_json) — admin-editable
- `InsightShortcut`: + `hidden`, `sort_order` (edit / duplicate / delete use the existing record)

## 9. Acceptance

- [ ] Goals /90 drawer: the leader shows 100; reference values show `Med`.
- [ ] Irene Guerrero shows 95 League and a lower World; a WSL / Liga F player with the same League score has a higher World.
- [ ] Switch League | World | Both: default League, applies everywhere, remembered after logout.
- [ ] Player Database: filters in one top bar; Position opens the existing pitch picker; Level L1–L5, Nationality and Contract filters work; LGE/WLD columns in Both; bigger crests with league + level.
- [ ] Club squad uses the same rows and columns as Player Database (B/W photos, Club column).
- [ ] Explore presets are roles, removable and addable; Rankings has a Position column; shortcuts can be edited, duplicated, hidden, reordered and deleted.
- [ ] Ask a question: free text + keyword autocomplete + editable pills + keyword list + recent / full history; it lives in the bottom panel of Insights.
- [ ] Compare: Mono add-player modal with filters; position templates; overlay radar with one line style and photos; Side by side replaces Pizza; bars named with photos.
- [ ] 11 Builder: per-view display, Top 10 styling, no colour lines, hideable panel; the developer's own additions intact.
