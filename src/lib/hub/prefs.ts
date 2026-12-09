import { HubScope } from "@/lib/hub/server";

/** Per-user preferences of The Hub in user_view_prefs: 'hub' (layout, standings tabs), 'hub.news', 'hub.video'. */
export async function getPrefs(s: HubScope, viewKey: string): Promise<any> {
  const { data, error } = await s.db
    .from("user_view_prefs")
    .select("display_json")
    .eq("user_key", prefsKey(s))
    .eq("view_key", viewKey)
    .maybeSingle();
  if (error) return {};
  return data?.display_json || {};
}

export async function setPrefs(s: HubScope, viewKey: string, patch: Record<string, unknown>) {
  const prev = await getPrefs(s, viewKey);
  const next = { ...prev, ...patch };
  const { error } = await s.db
    .from("user_view_prefs")
    .upsert({ user_key: prefsKey(s), view_key: viewKey, display_json: next, updated_at: new Date().toISOString() });
  if (error) throw error;
  return next;
}

/** user_view_prefs has no org column: the key carries it so two workspaces never share a layout. */
const prefsKey = (s: HubScope) => (s.orgId ? `${s.userKey}@${s.orgId}`.slice(0, 64) : s.userKey);
