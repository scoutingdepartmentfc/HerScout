"use client";

import React, { useState } from "react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { agenciesChanged } from "@/lib/agencies/useAgencies";
import type { Agent } from "@/lib/agencies/types";
import { BTN_LINE, BTN_MAIN, ErrorLine, FIELD, PhoneField, type PhoneValue } from "./bits";

/** New agent of an agency, or edit one. */
export function AgentForm({
  agencyId,
  country,
  agent,
  onSaved,
  onCancel,
}: {
  agencyId: string;
  country?: string | null;
  agent?: Agent;
  onSaved: (agentId: string) => void;
  onCancel: () => void;
}) {
  const { call } = useScopedFetch();
  const [name, setName] = useState(agent?.name || "");
  const [phone, setPhone] = useState<PhoneValue>(agent?.phone || "");
  const [email, setEmail] = useState(agent?.email || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (busy || !name.trim() || phone === null) return;
    setBusy(true);
    setError(null);
    try {
      const url = `/api/agencies/${agencyId}/agents`;
      const fields = { name, phone, email };
      const id = agent
        ? (await call(url, { method: "PATCH", body: { agentId: agent.id, ...fields } }), agent.id)
        : (await call<{ agent: Agent }>(url, { method: "POST", body: fields })).agent.id;
      agenciesChanged();
      onSaved(id);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-[2px] border border-[var(--rule-strong)] p-3">
      <input autoFocus value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder="Agent name" aria-label="Agent name" className={FIELD} />
      <PhoneField initial={agent?.phone} country={country} onChange={setPhone} />
      <input type="email" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" className={FIELD} />
      <ErrorLine>{error}</ErrorLine>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={BTN_LINE}>
          Cancel
        </button>
        <button type="button" onClick={save} disabled={busy || !name.trim() || phone === null} className={BTN_MAIN}>
          {busy ? "Saving…" : agent ? "Save agent" : "Add agent"}
        </button>
      </div>
    </div>
  );
}
