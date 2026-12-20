import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export interface ScoutSimilarItem {
  id: string;
  name: string;
  photoUrl?: string | null;
  country?: string | null;
  teamName: string;
  age: number | null;
  position: string;
  reason?: string;
  scoutName: string;
  createdAt: string;
}

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const playerId = context.params.id;
  if (!playerId || !supabaseAdmin) {
    return NextResponse.json({ byScout: [] });
  }

  try {
    const collected = new Map<string, { id: string; name: string; club?: string; position?: string; reason?: string; scoutName: string; createdAt: string }>();

    // 1. Optional similar_tags table if present
    try {
      const { data: tagRows, error: tagErr } = await supabaseAdmin
        .from("similar_tags")
        .select("*")
        .or(`player_id.eq.${playerId},similar_player_id.eq.${playerId}`);
      if (!tagErr && Array.isArray(tagRows)) {
        for (const r of tagRows) {
          const otherId = r.player_id === playerId ? r.similar_player_id : r.player_id;
          if (!otherId || otherId === playerId) continue;
          if (!collected.has(otherId)) {
            collected.set(otherId, {
              id: otherId,
              name: r.similar_player_name || r.player_name || "Player",
              reason: r.reason || undefined,
              scoutName: r.scout_name || "Scout",
              createdAt: r.created_at || new Date().toISOString(),
            });
          }
        }
      }
    } catch {
      // ignore if table does not exist
    }

    // 2. Query scouting_reports (bidirectional: from this player's reports + from other players' reports referencing this player)
    const { data: ownReports } = await supabaseAdmin
      .from("scouting_reports")
      .select("id, player_id, player_name, player_club, primary_position, scout_name, created_at, sponda_data")
      .eq("player_id", playerId)
      .order("created_at", { ascending: false })
      .limit(20);

    for (const rep of ownReports || []) {
      const list = rep?.sponda_data?.similarPlayers;
      if (!Array.isArray(list)) continue;
      for (const s of list) {
        const oid = s?.playerId || s?.id;
        if (!oid || oid === playerId || collected.has(oid)) continue;
        collected.set(oid, {
          id: oid,
          name: s.name || "Player",
          club: s.club || "",
          position: s.position || "",
          reason: s.reason || undefined,
          scoutName: rep.scout_name || rep?.sponda_data?.scoutName || "Scout",
          createdAt: rep.created_at || "",
        });
      }
    }

    // Reverse direction: reports on other players that tagged this playerId
    const { data: allTagged } = await supabaseAdmin
      .from("scouting_reports")
      .select("id, player_id, player_name, player_club, primary_position, scout_name, created_at, sponda_data")
      .not("sponda_data->similarPlayers", "is", null)
      .order("created_at", { ascending: false })
      .limit(100);

    for (const rep of allTagged || []) {
      if (!rep.player_id || rep.player_id === playerId) continue;
      const list = rep?.sponda_data?.similarPlayers;
      if (!Array.isArray(list)) continue;
      const match = list.find((s: any) => (s?.playerId || s?.id) === playerId);
      if (match && !collected.has(rep.player_id)) {
        collected.set(rep.player_id, {
          id: rep.player_id,
          name: rep.player_name || "Player",
          club: rep.player_club || "",
          position: rep.primary_position || "",
          reason: match.reason || undefined,
          scoutName: rep.scout_name || rep?.sponda_data?.scoutName || "Scout",
          createdAt: rep.created_at || "",
        });
      }
    }

    const ids = Array.from(collected.keys());
    if (ids.length === 0) {
      return NextResponse.json({ byScout: [] });
    }

    // Enrich with player metadata from players table
    const { data: pRows } = await supabaseAdmin
      .from("players")
      .select("id, name, match_name, photo_url, country, team_name, birth_date, position")
      .in("id", ids);

    const pMap = new Map<string, any>();
    for (const p of pRows || []) pMap.set(p.id, p);

    const byScout: ScoutSimilarItem[] = ids.map((id) => {
      const base = collected.get(id)!;
      const p = pMap.get(id);
      const age = p?.birth_date
        ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / (365.25 * 24 * 3600 * 1000))
        : null;
      return {
        id,
        name: p?.match_name || p?.name || base.name,
        photoUrl: p?.photo_url || null,
        country: p?.country || null,
        teamName: p?.team_name || base.club || "—",
        age,
        position: p?.position || base.position || "—",
        reason: base.reason,
        scoutName: base.scoutName,
        createdAt: base.createdAt,
      };
    });

    return NextResponse.json({ byScout });
  } catch (err: any) {
    return NextResponse.json({ byScout: [], error: err?.message || "Failed to load similar" });
  }
}
