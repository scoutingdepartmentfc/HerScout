"use client";

import React, { useState } from "react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { agenciesChanged } from "@/lib/agencies/useAgencies";
import { countryByName } from "@/lib/agencies/countries";
import type { Agency } from "@/lib/agencies/types";
import { BTN_LINE, BTN_MAIN, BTN_TEXT, CountryPicker, ErrorLine, FIELD, LABEL, PhoneField, type PhoneValue } from "./bits";

type Row<T> = { key: number; value: T };
let nextKey = 0;
const rowsOf = <T,>(values: T[], empty: T): Row<T>[] => (values.length ? values : [empty]).map((value) => ({ key: nextKey++, value }));

/** Everything about an agency; admins can also merge another one into it or delete it. */
export function AgencyEditForm({ agency, others, isAdmin, onSaved, onDeleted, onCancel }: { agency: Agency; others: Agency[]; isAdmin: boolean; onSaved: () => void; onDeleted: () => void; onCancel: () => void }) {
  const { call } = useScopedFetch();
  const [name, setName] = useState(agency.name);
  const [country, setCountry] = useState(agency.country);
  const [website, setWebsite] = useState(agency.website || "");
  const [phones, setPhones] = useState<Row<PhoneValue>[]>(() => rowsOf<PhoneValue>(agency.phones, ""));
  const [emails, setEmails] = useState<Row<string>[]>(() => rowsOf(agency.emails, ""));
  const [notes, setNotes] = useState(agency.notes || "");
  const [independent, setIndependent] = useState(agency.isIndependent);
  const [dropId, setDropId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const badPhone = phones.some((p) => p.value === null);

  const run = async (fn: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      agenciesChanged();
      done();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };
  const save = () =>
    run(
      () =>
        call(`/api/agencies/${agency.id}`, {
          method: "PATCH",
          body: { name, country, website, notes, isIndependent: independent, phones: phones.map((p) => p.value).filter(Boolean), emails: emails.map((e) => e.value).filter((e) => e.trim()) },
        }),
      onSaved
    );
  const drop = others.find((a) => a.id === dropId);

  return (
    <div className="space-y-4 text-[var(--text)]">
      <label className="block">
        <span className={`${LABEL} mb-1.5 block`}>Name</span>
        <input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} className={FIELD} />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <span className={`${LABEL} mb-1.5 block`}>Country</span>
          <CountryPicker label="Country" value={countryByName(country)} onChange={(c) => setCountry(c.name)} />
        </div>
        <label className="block">
          <span className={`${LABEL} mb-1.5 block`}>Website</span>
          <input value={website} maxLength={300} onChange={(e) => setWebsite(e.target.value)} placeholder="agency.com" className={FIELD} />
        </label>
      </div>
      <div>
        <span className={`${LABEL} mb-1.5 block`}>Phones</span>
        <div className="space-y-2">
          {phones.map((p) => (
            <PhoneField key={p.key} initial={p.value} country={country} onChange={(value) => setPhones((all) => all.map((x) => (x.key === p.key ? { ...x, value } : x)))} />
          ))}
        </div>
        <button type="button" onClick={() => setPhones([...phones, ...rowsOf<PhoneValue>([], "")])} className={`${BTN_TEXT} mt-2`}>+ Phone</button>
      </div>
      <div>
        <span className={`${LABEL} mb-1.5 block`}>Emails</span>
        <div className="space-y-2">
          {emails.map((m) => (
            <input key={m.key} type="email" aria-label="Email" value={m.value} maxLength={200} onChange={(e) => setEmails(emails.map((x) => (x.key === m.key ? { ...x, value: e.target.value } : x)))} className={FIELD} />
          ))}
        </div>
        <button type="button" onClick={() => setEmails([...emails, ...rowsOf([], "")])} className={`${BTN_TEXT} mt-2`}>+ Email</button>
      </div>
      <label className="block">
        <span className={`${LABEL} mb-1.5 block`}>Notes</span>
        <textarea value={notes} maxLength={4000} rows={3} onChange={(e) => setNotes(e.target.value)} className={`${FIELD} h-auto py-2`} />
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-[13px]">
        <input type="checkbox" checked={independent} onChange={(e) => setIndependent(e.target.checked)} className="accent-[#EDEBE6]" />
        Independent agent
      </label>
      <ErrorLine>{error}</ErrorLine>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={BTN_LINE}>Cancel</button>
        <button type="button" onClick={save} disabled={busy || !name.trim() || badPhone} className={BTN_MAIN}>{busy ? "Saving…" : "Save"}</button>
      </div>
      {isAdmin && (
        <div className="space-y-3 border-t border-[var(--rule-strong)] pt-4">
          <span className={LABEL}>Admin</span>
          <div className="flex gap-2">
            <select value={dropId} onChange={(e) => setDropId(e.target.value)} aria-label="Agency to merge into this one" className={`${FIELD} [&>option]:bg-[#161615]`}>
              <option value="">Merge a duplicate into {agency.name}…</option>
              {others.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!drop || busy}
              onClick={() =>
                drop &&
                window.confirm(`Merge "${drop.name}" into "${agency.name}"? Its players, agents and PDFs move here and "${drop.name}" is deleted. This cannot be undone.`) &&
                run(() => call(`/api/agencies/${agency.id}/merge`, { method: "POST", body: { dropId: drop.id } }), onSaved)
              }
              className={BTN_LINE}
            >
              Merge
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => window.confirm(`Delete "${agency.name}" and its agents? This cannot be undone.`) && run(() => call(`/api/agencies/${agency.id}`, { method: "DELETE" }), onDeleted)}
            className={BTN_TEXT}
          >
            Delete agency
          </button>
        </div>
      )}
    </div>
  );
}
