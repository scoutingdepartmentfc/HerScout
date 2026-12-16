# Sponda — Agencies, market value, Bargain, League & Club filters

Works on top of v3.9 and the Rating update. Do not rebuild existing screens. Keep everything the developer already built: the pitch position picker, ID matching, position mapping and the 11 Builder additions. **Player Database keeps its title.** No new item in the main navigation.

Visual rules (unchanged): Mono black / white / grey. Colour only on scores (90+ #7369F0 · 80–89 #6EE891 · 72–79 #55B862 · 60–71 #F4C35C · <60 #FFFFFF). Red #D21F12 only for alerts (contract ≤ 12 months, expired, injuries). No other colour — **no blue anywhere** (remove it from the Clubs filter).

Mockups: `mockups/15a`–`15h`. The clickable HTML is in `mockups-html/`:
- `profile_agency_value.html`: open it as is, or with `#edit` or `#value`.
- `agencies_value_filters.html`: open it with `#value`, `#agencies`, `#agency`, `#leagues` or `#clubs`.
- **Ignore the `#rep` view.** It is an old board that showed the card states side by side, not a screen.

---

## 1. Agencies and agents

### 1.1 Data model
| Entity | Fields |
|---|---|
| **Agency** | id, name, country, website, phones[] (E.164), emails[], notes, is_independent (bool), created_by, created_at |
| **Agent** | id, agency_id, name, phone (E.164), email, notes |
| **Representation** | id, player_id, agency_id, agent_id (nullable), since, until (nullable), added_by, added_at |
| **Portfolio** | id, agency_id, file (PDF), title, season label, pages, uploaded_by, uploaded_at |

- A player has **one current representation**: the row with `until = null`. Changing the agency closes the old row (sets `until`) and opens a new one, which builds the **history**.
- **Independent agent:** one-person agencies. When "Independent agent" is ticked, the system creates the Agency and one Agent with the same name and contact details in one step. The agency is labelled "Independent" in lists.
- **Phones:** stored in E.164 format (`+34612345678`) and shown formatted (`+34 612 345 678`). The prefix dropdown shows a flag and the code, searchable by country, and defaults to the agency's country. On mobile, the ☎ button opens `tel:` and a second option opens WhatsApp `https://wa.me/<number>`. ✉ opens `mailto:`.
- **Duplicates:** when someone creates an agency, a fuzzy match on the name (ignoring case, accents, "S.L.", "Management", "Mgmt", "Agency", "Sports") shows "Did you mean Promoesport?" before creating it. Admins can **merge** two agencies: representations, agents and PDFs move to the one that is kept.
- **Permissions:** every user of the organisation can create and edit. Only admins can delete or merge. Contact data is personal data: it is visible only inside the organisation, it never appears in exports shared outside, and it is never shared between organisations.
- **Watchlist alert:** when a watched player's agency changes → notification "Agency change: X → Y".

### 1.2 Player profile (15a, 15b, 15c)
**The profile stays as it is.** Only **one line** is added in the header, under the contract line:

`AGENCY [WS] Wasserman · Laura Ruiz · ☎ ✉ ✎ · VALUE €180k EST · BARGAIN`

- Clicking the agency name or ✎ opens a **popover** (15b). The page does not change.
  - Agency field with **typeahead** over the agency database. Each result shows its initials box, name, flag and number of players. The last option is always `+ Create agency "<typed text>"`.
  - Choosing "Create" expands the popover with a short form: name (pre-filled), prefix + phone, email, country, ☐ Independent agent, and the button **Create & link**. The rest of the agency's data is completed later on the agency page.
  - Agent field: a dropdown of that agency's agents only, plus `+ New agent` (name, prefix + phone, email).
  - `History (n)` lists earlier representations with dates.
  - The agency and agent contact details are shown automatically, never typed per player.
- With no agency: `AGENCY — + Add`.
- Clicking the value or BARGAIN opens the **value popover** (15c). See section 2.

### 1.3 Agencies screen (15e)
- Reached **only from Player Database**, with the button `Agencies →` in its header. Breadcrumb: `Player Database / Agencies`, with a `← Players` button.
- Search across agency and agent names. Filters: Country, Type (Agency / Independent), League, Contracts ≤ 12 m.
- Columns: Agency (initials box, flag), Type (`Agency · n agents` / `Independent`), Players, Leagues, Avg LGE (score colour), Contracts ≤ 12 m (red number), Portfolios (n PDF), →.
- `+ New agency` opens the same form as in the profile.

### 1.4 Agency page (15f)
- Header: initials box, name, country · type · agents · website. Stats: Players, Avg LGE, Leagues, Contracts ≤ 12 m (red). `Edit` button.
- Three cards:
  - **Contact:** phones and emails, with ☎ ✉ buttons.
  - **Agents:** name, number of players, phone · email, ☎ ✉ buttons, and `+ Add`.
  - **Portfolios:** the list of PDFs (title, season, pages, date) with an inline `Preview` (PDF viewer in a modal), a drop zone and `+ Upload PDF`. PDF only, up to 25 MB. Delete is admin only.
- Below: **Players** table with the **same row component, columns and filters as Player Database**. Do not build a new table.

### 1.5 Player Database
- New filters: **Agency** and **Agent** (typeahead, several allowed).
- Optional column `Agency`, hidden by default and available in the column picker.

---

## 2. Market value for every player

### 2.1 Rules
- **Missing value is `null`, never 0.** Migrate: every current `0` coming from Soccerdonna (SD) becomes `null` unless SD really says 0.
- If SD has a value, **use it**: tag `SD`. If the SD value is older than 12 months, show it in grey with the tooltip "SD value from MM/YYYY".
- If SD has no value, **estimate it**: tag `EST`.
- Display: `€180k EST`, `€1.60m SD`. **No `~` symbol**, because it reads like a minus sign. The `EST` tag already says that the value is estimated.

### 2.2 Estimate (kNN on comparables)
1. Candidates: players **with** an SD value, same position group, in the last 2 seasons.
2. Features, normalised:
   - World score;
   - age;
   - club level (L1–L5 / tier);
   - % of the team's minutes played;
   - senior caps;
   - months of contract left.
   If contract data is missing, drop that feature for this player and widen the range.
3. Take the **10 nearest** players. Use a distance-weighted **median** of their values (log scale).
4. Range = 25th–75th percentile of those 10.
5. Store: `market_value_est`, `range_low`, `range_high`, `comparables[]` (ids + values), `computed_at`.
6. Recompute nightly, and whenever the scores or SD data change.
7. **Backtest before release:** hide 20 % of the known SD values, estimate them, and report the median absolute % error by league level. Target: under 35 %. Send me the numbers.

### 2.3 Performance value
- The same kNN, **without club level, caps or contract**: only League score, World score, age and position. It answers "what are players who perform like her usually worth?".
- Store `performance_value` and its comparables.

### 2.4 Bargain
A player is **Bargain** when all of these are true:
- `performance_value ≥ 1.5 × market value` (SD or EST);
- League score ≥ 72;
- minutes this season ≥ **350′** **and** ≥ **40 %** of her team's minutes played so far. This rule is relative, so it works from the first matchdays.

All the thresholds are editable in Administration (they default to the values above).

**Always explained, never a bare label.** Tooltip in the list, and the same text in the profile popover:
> "Performs like players valued around **€520k**, but her market value is **€180k** (2.9× less)."
> Grey line below: "Estimated: no Soccerdonna value · range €130k–€250k · 10 comparable players". When the value is SD: "Soccerdonna value · MM/YYYY".

The tag is a white block with black text (`BARGAIN`), with no other colour.

### 2.5 Value popover (15c)
- Market value (big) with SD/EST, range and source.
- Performance value with "From her rating, age and position".
- The Bargain line, when it applies.
- `Valued like`: 3 comparables with their value, plus `+n more` (which opens the full list).
- `? How is this calculated`: a short plain-English explanation of the method.

### 2.6 Player Database (15d)
- The Value column shows the SD or EST tag. BARGAIN appears to the left of the value.
- The legend above the table: `SD = Soccerdonna · EST = Estimated by Sponda`.
- **Value filter:** works on the market value, and has an `Include estimated values` toggle (on by default). The pill reads `€30k – €2m · incl. est.`.
- **`Bargains only` checkbox** in the filter bar.
- Sorting by Value uses SD, or EST when there is no SD. Nulls go last.
- Insights: new shortcut **"Bargains"**, which opens the list filtered to bargains and sorted by the performance ÷ market ratio.

---

## 3. Leagues filter (15g)
Same data and logic as now. Only the presentation changes, to Mono and something more practical.

- **Modal** with a title, search box and counter (`2 selected · 184 leagues`).
- **Selected:** chips with ✕ at the top.
- **Quick pick:**
  - All L1, All L2, L3, L4, L5;
  - Opta leagues, Wyscout leagues;
  - International cups;
  - Recent (the last selections the user made).
  Each quick pick adds its whole set, and clicking it again removes it.
- **Region tabs:** All · Europe · Americas · Asia & Oceania · Africa.
- **Compact grid:** 3 columns, grouped by country (flag + name), one row per league: checkbox · name · level tag (L1–L5) · source (`OP` / `WY`, grey). Roughly 25 leagues are visible without scrolling, instead of the current large cards.
- Footer: `≈ n players in selection` · Clear · Done.

## 4. Clubs filter (15h)
- **Keep the current card style, in greys.** Remove all the blue. A selected card gets a white border and a ✓ in the corner.
- Cards are a bit smaller: 5 per row, crest, name, `league · level` underneath.
- **Show:** `Clubs in selected leagues (34)` (default when leagues are selected) | `All clubs (983)`.
- **Group:** A–Z | By league. An A–Z jump bar.
- Selected chips with ✕ at the top. Footer: Clear · Done.

---

## 5. Open questions for the developer (answer before coding)
1. How is the SD value stored today? Exactly where does the 0 for "missing" come from?
2. Is there an SD value date? If not, can it be captured from now on?
3. Does every player have contract data? What % of players have none, by league?
4. Is there already a table for agents or agencies, or a free-text field that should be migrated?
5. File storage for PDFs: which service is used and what are its limits?
6. Is phone formatting handled with a library (e.g. libphonenumber)?
