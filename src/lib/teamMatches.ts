/**
 * Matches each team has played in a league and season, for the Low sample rule (lib/sampleSize).
 * Opta: matches with player data. Leagues without them in `matches` (Wyscout imports, calendar only): the most
 * matches played by any player of the team.
 */
export interface SeasonRow {
  competition_id: string;
  season_id: string;
  team_id: string | null;
  matches_played?: number | string | null;
}
interface MatchRow {
  competition_id: string;
  season_id: string;
  home_team_id: string | null;
  away_team_id: string | null;
}

const keyOf = (r: { competition_id: string; season_id: string }, teamId: string | null) =>
  `${r.competition_id}|${r.season_id}|${teamId}`;

export class TeamMatches {
  private fromMatches = new Map<string, number>();
  private fromPlayers = new Map<string, number>();

  constructor(matches: MatchRow[], rows: SeasonRow[]) {
    for (const m of matches) {
      for (const t of [m.home_team_id, m.away_team_id]) {
        if (t) this.fromMatches.set(keyOf(m, t), (this.fromMatches.get(keyOf(m, t)) || 0) + 1);
      }
    }
    for (const r of rows) {
      const k = keyOf(r, r.team_id);
      if (r.team_id) this.fromPlayers.set(k, Math.max(this.fromPlayers.get(k) || 0, Number(r.matches_played) || 0));
    }
  }

  of(row: SeasonRow | null | undefined): number {
    if (!row?.team_id) return 0;
    const k = keyOf(row, row.team_id);
    return this.fromMatches.get(k) || this.fromPlayers.get(k) || 0;
  }
}

const PAGE = 1000;
const MATCH_FIELDS = "id, competition_id, season_id, home_team_id, away_team_id";

/** Every match with player data (a few thousand light rows). */
export async function fetchPlayedMatches(db: any): Promise<MatchRow[]> {
  const out: any[] = [];
  for (let lastId: string | null = null; ; ) {
    let q = db.from("matches").select(MATCH_FIELDS).eq("has_stats", true);
    if (lastId) q = q.gt("id", lastId);
    const { data, error } = await q.order("id").limit(PAGE);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
    lastId = data[data.length - 1].id;
  }
}

/** Only for the teams, leagues and seasons of these rows (a profile, a squad). */
export async function fetchTeamMatches(db: any, rows: (SeasonRow | null | undefined)[]): Promise<TeamMatches> {
  const uniq = new Map<string, SeasonRow>();
  for (const r of rows) if (r?.team_id) uniq.set(keyOf(r, r.team_id), r);
  const matches: MatchRow[] = [];
  const players: SeasonRow[] = [];
  await Promise.all(
    Array.from(uniq.values()).map(async (r) => {
      const { data, error } = await db
        .from("matches")
        .select(MATCH_FIELDS)
        .eq("competition_id", r.competition_id)
        .eq("season_id", r.season_id)
        .eq("has_stats", true)
        .or(`home_team_id.eq.${r.team_id},away_team_id.eq.${r.team_id}`);
      if (error) throw error;
      // Only her own team: the rival's count would be partial
      const side = (t: string | null) => (t === r.team_id ? t : null);
      if (data?.length) {
        matches.push(...data.map((m: any) => ({ ...m, home_team_id: side(m.home_team_id), away_team_id: side(m.away_team_id) })));
        return;
      }
      const { data: mates, error: err } = await db
        .from("player_season_stats")
        .select("competition_id, season_id, team_id, matches_played")
        .eq("competition_id", r.competition_id)
        .eq("season_id", r.season_id)
        .eq("team_id", r.team_id)
        .order("matches_played", { ascending: false, nullsFirst: false })
        .limit(1);
      if (err) throw err;
      players.push(...(mates || []));
    })
  );
  return new TeamMatches(matches, players);
}
