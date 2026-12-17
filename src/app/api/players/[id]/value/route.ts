import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { comparablesOf, loadPlayerValues, valueFieldsOf } from "@/lib/marketValueServer";

export const dynamic = "force-dynamic";

/** SPEC_AGENCIES_VALUE §2.5: market value, performance value, Bargain and the players they come from. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const [{ data: p, error }, values] = await Promise.all([
    db.from("players").select("id, market_value, market_value_updated_at, manual_overrides").eq("id", params.id).maybeSingle(),
    loadPlayerValues(),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!p) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  const fields = valueFieldsOf(values, p);
  const comparables = comparablesOf(values, p.id);
  return NextResponse.json(
    { ...fields, comparables: { market: fields.valueEst ? comparables.market : [], performance: comparables.performance }, computedAt: values.computedAt },
    { headers: { "Cache-Control": "no-store" } }
  );
}
