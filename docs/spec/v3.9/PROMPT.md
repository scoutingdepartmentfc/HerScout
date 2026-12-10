# Prompt for Claude Code — Sponda update v3.9

Paste everything below into Claude Code.

---

The current app is v3.6 plus the v3.8 items already applied and the developer's own features and improvements. This folder adds **v3.9: only changes to existing screens**, plus the **11 Builder changes from v3.8 that were never applied**. Add the folder to the project's spec folder **next to** the existing files. Do not replace `SPEC.md` or `DESIGN_MONO.md`.

**Important — do not rebuild what exists:**
- Change only what `SPEC_V39.md` says. Keep every feature the developer added, especially in Player Database (the **pitch position picker** stays and is reused), Compare and the 11 Builder.
- `mockups-html/mono.css`, `mono.js.txt` and `hero.css` are **reference only**. Do not overwrite the app's styles with them. (`mono.js.txt` is `mono.js` renamed so Gmail lets it through. Rename it back to open the HTML locally.)
- In `v39.html`, only these views are valid: `#dbB`, `#dbB2`, `#club`, `#lab`, `#question4`, `#add`, `#radar4`, `#cmp`. The other views are discarded drafts.
- Photos and crests in the mockups are placeholders.
- If something here conflicts with existing work, ask me first.

**Files:**
- `SPEC_V39.md`:
  - §1 Scoring League / World;
  - §2 Player Database;
  - §3 Club squad;
  - §4 Lab presets, Rankings, shortcuts;
  - §5 Insights · Ask a question;
  - §6 Compare;
  - §7 11 Builder;
  - §8 data model;
  - §9 acceptance.
- `mockups/`: `13a`–`13h` (v3.9) and `9c`–`9f` (11 Builder).
- `mockups-html/`: `v39.html`, `builder11.html`, styles and fonts.

**Step 0 — audit first, no code:**
1. Read `SPEC_V39.md` and look at the mockups.
2. Inspect the code and list:
   - how the OVR and the per-metric percentiles are computed today (formula, minimum minutes, mean vs median);
   - where the tiers live, so the league coefficient can start from them;
   - the current Player Database filters and the pitch position picker;
   - the current Compare (add-player modal, radar, pizza, bars);
   - the current Insights "Build your own question" and shortcuts;
   - **everything the developer has built in the 11 Builder since v3.6**, so it is kept.
3. Propose a step-by-step plan and **wait for my OK**.

**Then, one commit per step:**

1. **Scoring (§1):**
   - percentile fixes (100 for the best, median, minimum sample);
   - league coefficients (T1 1.00 → T7 0.48, editable, calibration suggestion);
   - World score stored next to League;
   - recompute;
   - the `League | World | Both` switch (default League) and its display rules, the tooltip, and the `×0.72` tag.
2. **Player Database (§2):**
   - filters in one top bar, reusing the existing pitch picker from the Position pill;
   - the Level L1–L5, Nationality and Contract filters;
   - bigger crests with league + level;
   - LGE / WLD columns.
3. **Club squad (§3):** same row component as Player Database.
4. **The Lab (§4):** role presets in Explore, Position column in Rankings, edit / duplicate / hide / reorder / delete for shortcuts.
5. **Ask a question (§5):** replaces Build your own question, in the bottom panel of Insights:
   - keyword map (admin-editable) and parsing;
   - autocomplete, editable pills and the keyword list;
   - recent questions and full history.
6. **Compare (§6):**
   - Mono add-player modal with filters;
   - position templates;
   - overlay radar with one line style and photos;
   - Side by side replaces Pizza;
   - named bars.
7. **11 Builder (§7):** per-view display, Top 10 styling, no colour lines, hideable side panel. Keep all existing work.
8. **Tests and acceptance (§9).** Then send me a short report, including the before / after of 3 players' League and World scores (e.g. Irene Guerrero, a Liga F player, a WSL player).
