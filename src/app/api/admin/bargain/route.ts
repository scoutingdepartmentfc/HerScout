import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { DEFAULT_BARGAIN, validateBargain, type BargainSettings } from "@/lib/marketValue";
import { loadBargainSettings, loadPlayerValues, saveBargainSettings } from "@/lib/marketValueServer";

export const dynamic = "force-dynamic";

/** Bargain thresholds (SPEC_AGENCIES_VALUE §2.4), editable in Administration. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const [settings, values] = await Promise.all([loadBargainSettings(), loadPlayerValues()]);
  return NextResponse.json({ settings, defaults: DEFAULT_BARGAIN, computedAt: values.computedAt });
}

export async function PUT(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const s = Object.fromEntries(Object.keys(DEFAULT_BARGAIN).map((k) => [k, body?.[k]])) as unknown as BargainSettings;
  const wrong = validateBargain(s);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400 });
  try {
    await saveBargainSettings(s);
    return NextResponse.json({ settings: s });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not save" }, { status: 500 });
  }
}
