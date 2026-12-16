# Prompt for Claude Code — Sponda: agencies, market value, Bargain, filters

Paste everything below into Claude Code.

---

This folder adds agencies and agents, a market value for every player, a performance value with a "Bargain" tag, and a redesign of the Leagues and Clubs filters. It works on top of v3.9 and the Rating update. Add it to the project's spec folder. Where they differ, `SPEC_AGENCIES_VALUE.md` wins.

**Files:**
- `SPEC_AGENCIES_VALUE.md`: the full spec.
- `mockups/15a`–`15h`, as PNGs:
  - 15a: profile header line;
  - 15b: edit representation;
  - 15c: value popover;
  - 15d: Player Database with values and Bargain;
  - 15e: Agencies list;
  - 15f: agency page;
  - 15g: Leagues filter;
  - 15h: Clubs filter.
- `mockups-html/`: the same screens as clickable HTML.
  - `mono.js.txt` is `mono.js` renamed so Gmail lets it through. Rename it back before opening the HTML.
  - In `agencies_value_filters.html`, ignore the `#rep` view: it is an old board, not a screen.
  - The styles are reference only. Use the app's components.

**Do not rebuild existing screens.**
- The player profile keeps all its sections. Only one line is added in the header.
- **Player Database keeps its title.** No new item in the main navigation: Agencies is reached from a button in Player Database.
- Keep the pitch position picker, ID matching, position mapping and the 11 Builder additions.
- Mono style. No blue anywhere.

**Step 0 — audit first, no code:**
1. Read the spec.
2. Answer the 6 questions in section 5.
3. Show:
   - how the market value is stored today, and how many players have 0 or no value, by league;
   - how the current Leagues and Clubs filters are built.
4. Propose a plan and **wait for my OK**.

**Then, one commit per step:**
1. **Data:** turn "missing" values into `null` (migration plus a count before/after); add the tables `agencies`, `agents`, `representations`, `portfolios`; store phones in E.164.
2. **Agencies UI:**
   - the profile header line and the representation popover, with typeahead, `+ Create agency`, Independent agent and history;
   - the Agencies screen, reached from Player Database;
   - the agency page, with PDF upload and preview;
   - the Agency and Agent filters in Player Database;
   - the fuzzy duplicate warning and the admin merge;
   - the Watchlist alert when the agency changes.
3. **Market value:**
   - the kNN estimate with its range and comparables;
   - SD/EST tags, with no `~` symbol;
   - the stale-SD flag (older than 12 months);
   - the Value filter with "Include estimated values";
   - the nightly recompute.
   - **Run the backtest and send me the error by league level before going on.**
4. **Performance value and Bargain:**
   - performance value;
   - the Bargain rule (1.5×, LGE ≥ 72, ≥ 350′ and ≥ 40 % of team minutes), with the thresholds editable in Administration;
   - the tooltip and popover explanation;
   - the `Bargains only` filter and the "Bargains" Insights shortcut.
5. **Leagues filter (15g)** and **Clubs filter (15h):** in Mono, with quick picks, region tabs and the compact grid; clubs scoped to the selected leagues.
6. **Report to me:**
   - the answers to the questions;
   - the number of players with an SD value and with an EST value;
   - the backtest error;
   - the 10 strongest bargains in Liga F and in Brasileirão A1, with their market value, performance value and ratio;
   - screenshots of each screen.
