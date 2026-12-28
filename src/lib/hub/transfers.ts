/**
 * The Hub › Moves: transfers published by Soccerdonna (table player_transfers, filled by pipeline/fichajes.py and
 * by the player files) turned into the rows of the tile. Pure logic, no database.
 */
export interface TransferRow {
  tm_transfer_id: number | string;
  player_id: string;
  date: string; // yyyy-mm-dd
  club_from: string | null;
  club_to: string | null;
  club_from_badge_url: string | null;
  club_to_badge_url: string | null;
  loan: boolean | null;
}
export interface MoveClub {
  name: string;
  tier: string | null;
  leagueId: string | null; // Opta competition id
}
export interface HubMove {
  id: string;
  playerId: string;
  date: string;
  from: string;
  to: string;
  fromTier: string | null;
  toTier: string | null;
  loan: boolean;
  /** She goes back to the club that had loaned her out */
  loanEnd: boolean;
}

export const MOVES_DAYS_BACK = 30;
/** Signed moves that take effect soon (the January window is published weeks before). */
export const MOVES_DAYS_AHEAD = 14;

// Not a move to a club: released, retired, on a break
const NO_CLUB = /^(without club|vereinslos|retired|karriereende|career break|karrierepause|unknown|unbekannt|-)?$/i;

/** Soccerdonna club id inside its crest URL (…/wappen/932.png) → id of the club in `teams` ("sd-932"). */
export function sdTeamId(badgeUrl: string | null | undefined): string | null {
  const m = /\/wappen\/(\d+)\.png/.exec(badgeUrl || "");
  return m ? `sd-${m[1]}` : null;
}

const tierNo = (t: string | null) => (t ? Number(t.replace(/\D/g, "")) || null : null);
/** Levels climbed (T3 → T1 = 2). null when a club has no tier yet. */
function step(m: HubMove): number | null {
  const a = tierNo(m.fromTier);
  const b = tierNo(m.toTier);
  return a && b ? a - b : null;
}

/**
 * Latest move of each player to a club, only those from or to one of `leagues` (null = all). Biggest step up in
 * tier first, clubs without a tier last; then the most recent. Returns from a loan go at the end: they are not a
 * step up. `loans` = earlier loans of these players, to recognise the returns.
 */
export function hubMoves(rows: TransferRow[], clubs: Map<string, MoveClub>, leagues: Set<string> | null, loans: TransferRow[] = []): HubMove[] {
  const trip = (player: string, a: string | null, b: string | null) => `${player}|${sdTeamId(a)}|${sdTeamId(b)}`;
  const loanedOut = new Map<string, string>(); // first date of each loan
  for (const l of [...loans, ...rows]) {
    if (!l.loan) continue;
    const k = trip(l.player_id, l.club_from_badge_url, l.club_to_badge_url);
    if (!loanedOut.has(k) || l.date < loanedOut.get(k)!) loanedOut.set(k, l.date);
  }
  const latest = new Map<string, TransferRow>();
  for (const r of rows) {
    if (NO_CLUB.test((r.club_to || "").trim())) continue;
    const prev = latest.get(r.player_id);
    if (!prev || r.date > prev.date) latest.set(r.player_id, r);
  }
  const out: HubMove[] = [];
  for (const r of Array.from(latest.values())) {
    const from = clubs.get(sdTeamId(r.club_from_badge_url) || "");
    const to = clubs.get(sdTeamId(r.club_to_badge_url) || "");
    if (leagues && ![from, to].some((c) => c?.leagueId && leagues.has(c.leagueId))) continue;
    out.push({
      id: String(r.tm_transfer_id),
      playerId: r.player_id,
      date: r.date,
      from: from?.name || r.club_from || "—",
      to: to?.name || r.club_to || "—",
      fromTier: from?.tier || null,
      toTier: to?.tier || null,
      loan: !!r.loan,
      // The outward loan is on file, or it ends with the season / the year (loans start on the 1st)
      loanEnd:
        !!r.loan && ((loanedOut.get(trip(r.player_id, r.club_to_badge_url, r.club_from_badge_url)) || "9") < r.date || /-(12-31|06-30)$/.test(r.date)),
    });
  }
  return out.sort((a, b) => Number(a.loanEnd) - Number(b.loanEnd) || (step(b) ?? -99) - (step(a) ?? -99) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
