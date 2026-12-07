# Prompt for Claude Code — Sponda update v3.6 → v3.8

Paste everything below into Claude Code.

---

**v3.6 is installed**, and the developer has added his own features and improvements on top of it. This folder contains **only what is new** (v3.7 + v3.8). Add it to the project's spec folder **next to** the existing files. Do **not** replace `SPEC.md` or `DESIGN_MONO.md`.

**Important — do not rebuild what exists:**
- Profile, reports, report input, match report, Player Database, Clubs & Leagues tiers, Moves, header, theme… are already built. Do not restyle or "align" them to any older mockup.
- `mockups-html/mono.css`, `mono.js` and `hero.css` are **reference only**. Do not overwrite the app's styles with them.
- `add_to_watchlist.html` shows a profile page only as a background for the ☆ popover. Build the popover only.
- Keep every feature the developer added since v3.6. If something here conflicts with one, ask me first.

**Files:**
- `SPEC_CHANGES.md`:
  - §5c0 Clubs Explore world map;
  - §5d The Lab;
  - §5e Watchlists;
  - §5f Settings;
  - §6.13 automatic move detection;
  - data model additions;
  - acceptance criteria.
- `DESIGN_CHANGES.md`: §8c (v3.7) and §8d (v3.8) visual rules.
- `mockups/`:
  - `10a`–`10h`: The Lab;
  - `11a`–`11d`: Watchlists;
  - `7a_clubs_explore_*`: Clubs Explore;
  - `9c`–`9f`: 11 Builder.
- `mockups-html/`: the HTML of those screens.

**Step 0 — audit first, no code:**
1. Read the two .md files and look at the mockups.
2. Inspect the codebase and git history since v3.6. List:
   - the developer's own additions, so they are kept;
   - anything in this update that already exists or conflicts;
   - data gaps. In particular: how national-team and reserve/youth teams are flagged in the club history, whether it gives minutes per club per season, and which goalkeeper (PSxG, goals prevented) and long-range shooting metrics we have.
3. The Wyscout → 1–10 rating conversion is **already built**. Keep it; nothing to do (§6.13 C).
4. Propose a step-by-step plan and **wait for my OK**.

**Then, one commit per step:**

1. **Global touches:** nav "Comparison" → **The Lab** (the existing comparison becomes its Compare view), and page titles at 40 px.
2. **Data model:**
   - small migrations for the new entities: `Watchlist`, `WatchlistMember`, `WatchlistItem`, `WatchlistStatus`, `WatchlistNote`, `WatchlistEvent`, `AlertRule`, `Board`, `OrgSettings`, `TierHistory`, `InsightShortcut`, `UserViewPrefs`, `League.transfer_window`, plus the new fields on `Move`;
   - if watchlists already exist, migrate them without losing data;
   - seed the default watchlist statuses and the default scale colours.
3. **Automatic move detection (§6.13 A–B):**
   - the main club per season by minutes; check every consecutive season pair since the data starts;
   - **national-team, reserve and youth teams never count**;
   - loans typed, tier snapshots per season, untagged moves recomputed, idempotent;
   - backfill once, then after every import;
   - admin review list;
   - report the counts.
4. **Settings (§5f):**
   - editable scale colours per organisation (red locked; warnings for colours that are too close or have low contrast);
   - editable watchlist statuses;
   - "My club" hidden for now.
5. **Watchlists (§5e, 11a–11d):** several lists with sharing, Table and Board views, quick view with notes and history, the ☆ popover everywhere, and alerts.
6. **The Lab (§5d, 10a–10h):**
   - filter bar with slider filters, Display popover and compare tray;
   - **Explore:** any metric on any axis, presets, Bars;
   - **Rankings**;
   - **Insights:** editable shortcuts, cards, map, "Sponda spotted"; no potential;
   - **Compare:** chart switch;
   - **Replace:** editable filters + map;
   - **Step-up:** simplified, free destination;
   - **My boards.**
7. **Clubs & Leagues Explore (§5c0, 7a_clubs_explore_*):**
   - world map entry with breadcrumb drill-down;
   - the current tiers screen becomes the "Tiers" sub-tab, unchanged;
   - use a real map library (d3-geo + Natural Earth / world-atlas); `worlddots.js` is only a drawing aid;
   - add `transfer_window` to the league editor.
8. **11 Builder (§8d, 9c–9f):**
   - display settings saved per view (Nº1 vs Top 10);
   - Top 10 names in Big Shoulders 18 px;
   - black position tags;
   - **no colour lines under the photo or the score**;
   - side panel restyled and hideable to a thin rail;
   - keep everything else the developer built in the 11 Builder.
9. **Later, if they take long (tell me):** the watchlist Pitch view, multi-panel boards and board alerts.

**Rules:**
- All UI text in English.
- No other business-logic changes.
- At the end of each step, show screenshots at 1440 and 1600 px and check the matching acceptance items in `SPEC_CHANGES.md`.
- Ask before improvising anything the data cannot support.
