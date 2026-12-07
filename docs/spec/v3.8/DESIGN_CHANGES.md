# DESIGN changes · v3.7 + v3.8 (on top of DESIGN_MONO v3.6)

These rules add to the DESIGN_MONO.md already in the project. Everything not listed here stays as it is.

### 8c. v3.7 — The Lab, Watchlists, page titles (they override anything above)

| Item | Rule |
|---|---|
| **Navigation** | "Comparison" becomes **The Lab** in the main nav (same position). |
| **Page titles** | Big Shoulders uppercase at **40 px** on every screen (THE LAB, WATCHLISTS, CLUBS & LEAGUES, MOVES, FULL REPORT, SCOUT REPORT, MATCH REPORT). Section/list titles inside a page: 30 px. The subtitle sits next to it in Space Grotesk 14 px muted. |
| **Background** | Plain page background; the app header band keeps its smoke. No photo backgrounds (the developer may add the club's own background later). |
| **Lab view tabs** | Compact buttons (40 px high): icon 24×19 at 75 % opacity + label in Big Shoulders 16 px uppercase. Active = paper box with ink text. The description shows only as a tooltip. Counters (Compare 3, My boards 4) in muted Unbounded 12 px. |
| **Filter bar** | One line of pills (34 px, radius 17). Label in mono 11 px muted + value. Active metric filters on a slightly lighter pill with ✕. "+ Filter" is dashed. Count + Display ▾ + Reset on the right. |
| **Sliders** | 2 px track (#2E2E2C), paper fill between the handles, 14 px paper handles with a 3 px dark ring. A 14-bar histogram of the population sits behind the track (selected range #5A5A57, rest #2A2A28). Value top-right in Unbounded 15 px; min/max under it in mono 11 px dim. |
| **Charts in the Lab** | Grid lines #1E1E1C. Average lines dashed #8A8A86. Players outside the filters = #3A3A38 dots. Players inside = scale colour. Selected = paper ring. Quadrant labels in mono 11.5 px muted. Labels: crest + name in Space Grotesk 13 px; never more than ~10 labels per chart. Scatter viewBox is wide (1150 × 500) so text keeps its size. |
| **Compare lines** | Players are told apart by line style (solid paper, dashed paper, solid grey, then dotted), never by new hues; the position average is dotted #5A5A57. Values keep the scale colour. |
| **Conclusion cards** | Mono label + Big Shoulders 34 px headline + one sentence in 14.5 px muted. Always show the sample size. |
| **Watchlist** | Left list as plain rows (40 px, active = 2 px paper left bar + #151514). Status = 7 px dot + name. Segmented controls (Table · Board · Pitch, statuses) are boxed, with the active one in paper. Table rows 60 px; actions only on hover. One alert icon per row: ↑ green #6EE891, ! red #D21F12, ● paper (new report). Quick view = 500 px right drawer over a dim page. |
| **Editable colours** | The scale colours come from `OrgSettings.scale_colors` (CSS variables `--s-90 … --s-00` set at load). Never hard-code them in components. Red stays fixed. |

### 8d. v3.8 — 11 Builder, Insights shortcuts, maps (override anything above)

| Item | Rule |
|---|---|
| **11 Builder · Top 10** | Each position box contains: a black position tag (#050505, white mono 11 px, 1 px #3A3A38 inner border) + ↻ + (muted), then 5 rows of 36 px: rank (mono 11 px dim) · crest 18 px or B/W photo 24 px · **name in Big Shoulders 18 px uppercase** · score in Unbounded 17 px scale colour. **No colour lines or bars under the photo or the score**: the number carries the colour. With "Details" on, a second line shows club · age in mono 11 px (row 44 px). |
| **11 Builder · display per view** | The Display block has two tabs, Nº1 view and Top 10 view. Each view keeps its own toggles (Crest, Details, Photo, Flag, Stats), saved per user (`UserViewPrefs`). Turning photos off in Top 10 never changes Nº1. |
| **11 Builder · side panel** | Mono labels, segmented controls boxed with the active one in paper (no green fills), switches for display, select for Pick by, My 11 as Save · Saved n · New · ⋯. "Hide ⟩" collapses it to a 52 px rail with icons (open, system, view, display, save) and the pitch takes the full width. |
| **Insights shortcuts** | 44 px buttons: icon 22×17 at 65 % opacity + Big Shoulders 16 px uppercase + count (Unbounded 12.5 px dim). Active = paper. "+ New shortcut" dashed. Descriptions only as tooltips. |
| **Player cards (Insights results)** | B/W photo 56×68, name Big Shoulders 20 px, flag + age + crest in mono, club in mono muted, chrome overall 30 px. |
| **Maps** | World map in greys (#3A3A38 dots or fills) on the panel background. Data points = 6 px circles in scale colour or paper (selected), 1.5 px dark ring. Country labels in mono 11.5 px muted, only for the selected country and countries far from crowded areas. |
| **Step-up** | Answer in Unbounded 96 px scale colour + label in Big Shoulders 44 px; sentence 18 px; 41-square bar (paper = did well, #2A2A28 = did not). Reasons 17 px with green + / red −. |

