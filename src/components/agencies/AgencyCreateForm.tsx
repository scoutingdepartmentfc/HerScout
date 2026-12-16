"use client";

import React, { useState } from "react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { countryByName } from "@/lib/agencies/countries";
import { agenciesChanged } from "@/lib/agencies/useAgencies";
import { BTN_LINE, BTN_MAIN, BTN_TEXT, CountryPicker, ErrorLine, FIELD, LABEL, PhoneField, type PhoneValue } from "./bits";

/** Short "new agency" form, the same in the profile popover and on the Agencies screen. */
export function AgencyCreateForm({
  initialName = "",
  submitLabel,
  onCreated,
  onUseExisting,
  onCancel,
}: {
  initialName?: string;
  submitLabel: string;
  onCreated: (agency: { id: string; agentId: string | null }) => Promise<void> | void;
  /** "Did you mean Promoesport?" → that one. */
  onUseExisting: (id: string) => void;
  onCancel: () => void;
}) {
  const { call } = useScopedFetch();
  const [name, setName] = useState(initialName);
  const [country, setCountry] = useState<string | null>(null);
  const [phone, setPhone] = useState<PhoneValue>("");
  const [email, setEmail] = useState("");
  const [independent, setIndependent] = useState(false);
  const [similar, setSimilar] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (force: boolean) => {
    if (busy || !name.trim() || phone === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call<{ id?: string; agentId?: string | null; similar?: { id: string; name: string }[] }>("/api/agencies", {
        method: "POST",
        body: { name, country, phones: phone ? [phone] : [], emails: email.trim() ? [email] : [], isIndependent: independent, force },
      });
      if (r.similar) return setSimilar(r.similar);
      agenciesChanged();
      await onCreated({ id: r.id!, agentId: r.agentId ?? null });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <label className="block">
        <span className={`${LABEL} mb-1.5 block`}>Name</span>
        <input
          autoFocus
          value={name}
          maxLength={150}
          onChange={(e) => {
            setName(e.target.value);
            setSimilar([]);
          }}
          className={FIELD}
        />
      </label>
      <div>
        <span className={`${LABEL} mb-1.5 block`}>Country</span>
        <CountryPicker label="Country" value={countryByName(country)} onChange={(c) => setCountry(c.name)} />
      </div>
      <div>
        <span className={`${LABEL} mb-1.5 block`}>Phone</span>
        <PhoneField country={country} onChange={setPhone} />
      </div>
      <label className="block">
        <span className={`${LABEL} mb-1.5 block`}>Email</span>
        <input type="email" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text)]">
        <input type="checkbox" checked={independent} onChange={(e) => setIndependent(e.target.checked)} className="accent-[#EDEBE6]" />
        Independent agent
        <span className="text-[var(--text-muted)]">· the agent is the agency</span>
      </label>
      {similar.length > 0 && (
        <div role="alert" className="rounded-[2px] border border-[var(--paper)] p-3 text-[13px] text-[var(--text)]">
          Did you mean{" "}
          {similar.map((s, i) => (
            <React.Fragment key={s.id}>
              {i > 0 && " or "}
              <button type="button" onClick={() => onUseExisting(s.id)} className="font-semibold underline underline-offset-2 hover:text-white">
                {s.name}
              </button>
            </React.Fragment>
          ))}
          ?
          <div className="mt-2">
            <button type="button" disabled={busy} onClick={() => submit(true)} className={BTN_TEXT}>
              No, create “{name.trim()}” anyway
            </button>
          </div>
        </div>
      )}
      <ErrorLine>{error}</ErrorLine>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className={BTN_LINE}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !name.trim() || phone === null || similar.length > 0} className={BTN_MAIN}>
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
