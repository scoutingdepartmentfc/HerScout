"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import {
  UserPlus,
  Users,
  Copy,
  Check,
  Edit3,
  Trash2,
  History,
  Ban,
  CheckCircle2,
  Link2,
} from "lucide-react";

const MODULES = [
  { key: "hub", label: "The Hub" },
  { key: "players", label: "Player Database" },
  { key: "clubs", label: "Clubs" },
  { key: "lab", label: "The Lab" },
  { key: "builder", label: "11 Builder" },
  { key: "reports", label: "Reports & Analysis" },
  { key: "matches", label: "Matches" },
  { key: "watchlist", label: "Watchlist" },
  { key: "settings", label: "Settings" },
] as const;

const ALL_PERMS: Record<string, boolean> = Object.fromEntries(MODULES.map((m) => [m.key, true]));

interface ScoutUser {
  id: string;
  name: string;
  email: string | null;
  role: "admin" | "scout" | "viewer";
  club_role?: "coach" | "analyst" | "scout" | "sporting_director" | "admin";
  status: "invited" | "active" | "disabled";
  permissions: Record<string, boolean>;
  login_count: number;
  last_login_at: string | null;
  invited_at: string | null;
}

interface AccessLog {
  id: string;
  email: string | null;
  event: string;
  ip: string | null;
  user_agent: string | null;
  logged_in_at: string;
}

export function UsersManager() {
  const [users, setUsers] = useState<ScoutUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);

  // Invite / Edit form state
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ScoutUser | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "scout" | "viewer">("scout");
  const [clubRole, setClubRole] = useState<"coach" | "analyst" | "scout" | "sporting_director" | "admin">("scout");
  const [perms, setPerms] = useState<Record<string, boolean>>({ ...ALL_PERMS });
  const [saving, setSaving] = useState(false);

  // Invite link feedback
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteTargetName, setInviteTargetName] = useState<string>("");
  const [inviteNote, setInviteNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  // Access logs modal
  const [logsUser, setLogsUser] = useState<ScoutUser | null>(null);
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) {
        if (j.migrationMissing) setMigrationMissing(true);
        throw new Error(j.error || "Could not load users");
      }
      setUsers(j.users || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openInvite = () => {
    setEditing(null);
    setName("");
    setEmail("");
    setRole("scout");
    setClubRole("scout");
    setPerms({ ...ALL_PERMS });
    setInviteLink(null);
    setInviteNote(null);
    setShowForm(true);
  };

  const openEdit = (u: ScoutUser) => {
    setEditing(u);
    setName(u.name);
    setEmail(u.email || "");
    setRole(u.role);
    setClubRole(u.club_role || (u.role === "admin" ? "admin" : u.role === "viewer" ? "analyst" : "scout"));
    setPerms({ ...ALL_PERMS, ...(u.permissions || {}) });
    setInviteLink(null);
    setInviteNote(null);
    setShowForm(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setInviteLink(null);
    setInviteNote(null);
    try {
      if (editing) {
        const res = await fetch("/api/admin/users", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editing.id, name, email, role, club_role: clubRole, permissions: perms }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || "Could not update user");
        setShowForm(false);
      } else {
        const res = await fetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, role, club_role: clubRole, permissions: perms, sendEmail: true }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || "Could not invite user");
        setInviteLink(j.inviteLink || null);
        setInviteTargetName(name);
        setInviteNote(
          j.emailSent
            ? `Invitation email sent to ${email}. You can also copy the registration link below.`
            : `Scout created! Copy this registration link and send it to ${name} (WhatsApp, email, etc.):`
        );
        setShowForm(false);
      }
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (u: ScoutUser) => {
    const nextStatus = u.status === "disabled" ? "active" : "disabled";
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, status: nextStatus }),
    });
    if (res.ok) await load();
  };

  const copyLinkFor = async (u: ScoutUser) => {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, action: "resend_invite" }),
    });
    const j = await res.json();
    if (res.ok && j.inviteLink) {
      setInviteLink(j.inviteLink);
      setInviteTargetName(u.name);
      setInviteNote(`Direct access link for ${u.name} (${u.email}):`);
      navigator.clipboard?.writeText(j.inviteLink).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const deleteUser = async (u: ScoutUser) => {
    if (!confirm(`Delete ${u.name} (${u.email || "no email"})? This removes their access permanently.`)) return;
    const res = await fetch(`/api/admin/users?id=${encodeURIComponent(u.id)}`, { method: "DELETE" });
    if (res.ok) await load();
  };

  const openLogs = async (u: ScoutUser) => {
    setLogsUser(u);
    setLogs([]);
    setLogsLoading(true);
    try {
      const res = await fetch(`/api/admin/users?logs=${encodeURIComponent(u.id)}`, { cache: "no-store" });
      const j = await res.json();
      setLogs(j.logs || []);
    } finally {
      setLogsLoading(false);
    }
  };

  const copyCurrentLink = () => {
    if (!inviteLink) return;
    navigator.clipboard?.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyInviteMessage = () => {
    if (!inviteLink) return;
    const who = inviteTargetName ? ` ${inviteTargetName}` : "";
    const msg = `Hola${who}, te damos la bienvenida a SPONDA (Women's Football Intelligence).\nActiva tu cuenta personal de Scout y elige tu contraseña desde este enlace:\n${inviteLink}`;
    navigator.clipboard?.writeText(msg);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2500);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            Scouts &amp; Access Control
          </CardTitle>
          <CardDescription>
            Invite scouts by email, track their logins, control visible sections, or disable/delete accounts.
          </CardDescription>
        </div>
        <Button size="sm" leftIcon={<UserPlus className="w-3.5 h-3.5" />} onClick={openInvite}>
          Invite Scout
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {migrationMissing && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            Run migration <code>supabase/migrations/20261217120000_scout_auth.sql</code> in Supabase SQL Editor to enable scout emails, login counts, and permissions.
          </div>
        )}

        {error && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">{error}</div>}

        {inviteLink && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2">
            <div className="text-xs text-emerald-200">{inviteNote}</div>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={inviteLink}
                className="flex-1 rounded border border-white/15 bg-black/40 px-2.5 py-1.5 font-mono text-[11px] text-white"
              />
              <Button size="sm" variant="outline" leftIcon={copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} onClick={copyCurrentLink}>
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button size="sm" leftIcon={copiedMsg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} onClick={copyInviteMessage}>
                {copiedMsg ? "Message copied" : "Copy message"}
              </Button>
            </div>
          </div>
        )}

        {showForm && (
          <form onSubmit={submitForm} className="rounded-lg border border-[var(--rule-strong)] bg-black/25 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{editing ? `Edit ${editing.name}` : "Invite new scout"}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="text-xs text-[var(--text-muted)] hover:text-white">
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--text-muted)] mb-1">Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Fonsi" required />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--text-muted)] mb-1">Email</label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="fonsi@club.com" required />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--text-muted)] mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as any)}
                  className="h-9 w-full rounded-md border border-[var(--rule-strong)] bg-[var(--panel)] px-2.5 text-sm text-[var(--text)]"
                >
                  <option value="scout">Scout (all except Admin)</option>
                  <option value="viewer">Viewer (read-only)</option>
                  <option value="admin">Admin (full access)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--text-muted)] mb-1">Club Role (My Club)</label>
                <select
                  value={clubRole}
                  onChange={(e) => setClubRole(e.target.value as any)}
                  className="h-9 w-full rounded-md border border-[var(--rule-strong)] bg-[var(--panel)] px-2.5 text-sm text-[var(--text)]"
                >
                  <option value="coach">Coach</option>
                  <option value="analyst">Analyst</option>
                  <option value="scout">Scout</option>
                  <option value="sporting_director">Sporting director</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-[var(--text-muted)] mb-2">
                Visible sections (Administration is always hidden unless Role = Admin)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {MODULES.map((m) => (
                  <label key={m.key} className="flex items-center gap-2 rounded border border-[var(--rule)] px-2.5 py-1.5 text-xs cursor-pointer hover:border-[var(--text-dim)]">
                    <input
                      type="checkbox"
                      checked={perms[m.key] !== false}
                      onChange={(e) => setPerms((p) => ({ ...p, [m.key]: e.target.checked }))}
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" isLoading={saving}>
                {editing ? "Save changes" : "Create Scout & Get Link"}
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="text-xs text-[var(--text-muted)] py-4">Loading scouts…</div>
        ) : users.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] py-4">No scouts yet. Click &ldquo;Invite Scout&rdquo; to add Fonsi.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--rule-strong)] font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Scout</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">Logins</th>
                  <th className="py-2 pr-3">Last access</th>
                  <th className="py-2 pr-3">Sections</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const enabledCount = MODULES.filter((m) => u.permissions?.[m.key] !== false).length;
                  return (
                    <tr key={u.id} className="border-b border-[var(--rule)] hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-semibold">{u.name}</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">{u.email || "—"}</td>
                      <td className="py-2.5 pr-3 uppercase font-mono text-[10px]">{u.role}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={u.status === "active" ? "success" : u.status === "invited" ? "warning" : "destructive"}
                        >
                          {u.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono">{u.login_count || 0}</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">
                        {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never"}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">
                        {enabledCount}/{MODULES.length}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openLogs(u)} title="Access history" className="p-1.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-white">
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {u.email && (
                            <button type="button" onClick={() => copyLinkFor(u)} title="Copy invite / magic link" className="p-1.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-white">
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button type="button" onClick={() => openEdit(u)} title="Edit scout & permissions" className="p-1.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-white">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStatus(u)}
                            title={u.status === "disabled" ? "Enable account" : "Disable account"}
                            className="p-1.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-white"
                          >
                            {u.status === "disabled" ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Ban className="w-3.5 h-3.5 text-amber-400" />}
                          </button>
                          <button type="button" onClick={() => deleteUser(u)} title="Delete permanently" className="p-1.5 rounded hover:bg-red-500/20 text-[var(--text-muted)] hover:text-red-400">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {logsUser && (
          <div className="rounded-lg border border-[var(--rule-strong)] bg-black/35 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold">Access history · {logsUser.name}</h4>
              <button type="button" onClick={() => setLogsUser(null)} className="text-xs text-[var(--text-muted)] hover:text-white">
                Close
              </button>
            </div>
            {logsLoading ? (
              <div className="text-xs text-[var(--text-muted)]">Loading…</div>
            ) : logs.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)]">No logins recorded yet.</div>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px]">
                {logs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-3 border-b border-[var(--rule)] py-1">
                    <span>{new Date(l.logged_in_at).toLocaleString()}</span>
                    <span className="uppercase text-[10px] text-primary">{l.event}</span>
                    <span className="truncate text-[var(--text-muted)] max-w-[240px]">{l.ip || "—"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
