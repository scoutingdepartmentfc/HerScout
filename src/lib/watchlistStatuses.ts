import { byOrg } from "@/lib/orgScope";

export interface WatchlistStatus {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  is_default: boolean;
  is_discarded: boolean;
}

/** Closed palette for statuses: greys + scale colours, never red (SPEC v3.7 §5f). Scale ones follow the org's colours. */
export const STATUS_PALETTE = ["#EDEBE6", "#C9C7C2", "#8A8A86", "#5A5A57", "var(--s-90)", "var(--s-80)", "var(--s-72)", "var(--s-60)"];

export const DEFAULT_STATUSES: Omit<WatchlistStatus, "id">[] = [
  { name: "Priority", color: "#EDEBE6", sort_order: 0, is_default: false, is_discarded: false },
  { name: "Monitoring", color: "#8A8A86", sort_order: 1, is_default: true, is_discarded: false },
  { name: "Contacting", color: "var(--s-80)", sort_order: 2, is_default: false, is_discarded: false },
  { name: "Discarded", color: "#5A5A57", sort_order: 3, is_default: false, is_discarded: true },
];

const COLS = "id, name, color, sort_order, is_default, is_discarded";

/** Statuses of an organisation; a workspace without any gets the default set on first use. */
export async function loadStatuses(db: any, orgId: string | null): Promise<WatchlistStatus[]> {
  const { data, error } = await byOrg(db.from("watchlist_statuses").select(COLS), orgId).order("sort_order");
  if (error) throw error;
  if (data?.length) return data;
  const { data: created, error: insErr } = await db
    .from("watchlist_statuses")
    .insert(DEFAULT_STATUSES.map((s) => ({ ...s, organization_id: orgId })))
    .select(COLS);
  if (insErr) throw insErr;
  return (created || []).sort((a: WatchlistStatus, b: WatchlistStatus) => a.sort_order - b.sort_order);
}
