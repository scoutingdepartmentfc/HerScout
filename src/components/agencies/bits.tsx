"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Modal, type ModalProps } from "@/components/ui/Modal";
import { AsYouType } from "libphonenumber-js";
import { COUNTRIES, countryByName, flagOf, phoneCountry, type Country } from "@/lib/agencies/countries";
import { initials, matchesText } from "@/lib/agencies/names";
import { formatPhone, telUrl, toE164, whatsappUrl } from "@/lib/agencies/phone";

/** Pieces shared by the profile popover, the Agencies screen and the agency page (Mono style). */
export const LABEL = "font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]";
export const FIELD =
  "w-full h-[36px] px-2.5 bg-transparent border border-[var(--rule-strong)] rounded-[2px] text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--paper)]";
const BTN = "inline-flex items-center justify-center gap-1.5 h-[34px] px-3 rounded-[2px] font-mono text-[11px] uppercase tracking-[0.04em] whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none";
export const BTN_LINE = `${BTN} border border-[var(--rule-strong)] text-[var(--text)] hover:border-[#5A5A57]`;
export const BTN_MAIN = `${BTN} bg-[var(--paper)] text-[var(--ink)] font-bold hover:bg-white`;
export const BTN_TEXT = "font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40";

export const Flag = ({ country, className = "" }: { country?: Country; className?: string }) => {
  const url = flagOf(country);
  return url ? <img src={url} alt={country!.name} title={country!.name} className={`h-3 w-[18px] shrink-0 object-cover ${className}`} /> : null;
};

export function InitialsBox({ name, size = 30 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(9.5, Math.round(size * 0.32)) }}
      className="inline-flex shrink-0 items-center justify-center rounded-[2px] border border-[var(--rule-strong)] bg-[#1B1B1A] font-mono font-bold text-[var(--text)]"
    >
      {initials(name)}
    </span>
  );
}

const openStack: object[] = [];

/** Closes when clicking outside or with Escape (only the innermost open piece). */
export function useDismiss(open: boolean, close: () => void, ...refs: React.RefObject<HTMLElement>[]) {
  const fn = useRef(close);
  fn.current = close;
  useEffect(() => {
    if (!open) return;
    const me = {};
    openStack.push(me);
    const down = (e: MouseEvent) => {
      if (!refs.some((r) => r.current?.contains(e.target as Node))) fn.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && openStack[openStack.length - 1] === me) {
        e.preventDefault();
        fn.current();
      }
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      openStack.splice(openStack.indexOf(me), 1);
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

const ICON = "inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[2px] border border-[var(--rule-strong)] text-[13px] leading-none text-[var(--text-muted)] hover:border-[#5A5A57] hover:text-[var(--text)]";

/** ☎ (Call / WhatsApp) and ✉. Never printed. */
export function ContactButtons({ phone, email, who }: { phone?: string | null; email?: string | null; who: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 print:hidden">
      {phone && (
        <span ref={ref} className="relative inline-flex">
          <button type="button" className={ICON} aria-expanded={open} aria-label={`Phone ${who}`} title={formatPhone(phone)} onClick={() => setOpen(!open)}>
            ☎︎
          </button>
          {open && (
            <span className="absolute left-0 top-[calc(100%+4px)] z-[70] flex w-[190px] flex-col rounded-[2px] border border-[#3A3A38] bg-[#161615] py-1 shadow-[0_18px_40px_rgba(0,0,0,.6)]">
              <span className="px-3 py-1.5 font-mono text-[12px] text-[var(--text)]">{formatPhone(phone)}</span>
              <a href={telUrl(phone)} className="px-3 py-2 text-[13px] text-[var(--text)] hover:bg-white/[0.06]">
                Call
              </a>
              <a href={whatsappUrl(phone)} target="_blank" rel="noopener noreferrer" className="px-3 py-2 text-[13px] text-[var(--text)] hover:bg-white/[0.06]">
                WhatsApp
              </a>
            </span>
          )}
        </span>
      )}
      {email && (
        <a href={`mailto:${email}`} className={ICON} aria-label={`Email ${who}`} title={email}>
          ✉︎
        </a>
      )}
    </span>
  );
}

/** Country list with search; `dial` shows the phone prefixes. */
export function CountryPicker({ value, onChange, dial, label }: { value?: Country; onChange: (c: Country) => void; dial?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const shown = COUNTRIES.filter((c) => !q.trim() || matchesText(c.name, q) || (dial && /\d/.test(q) && c.dial.includes(q.replace(/\D/g, ""))));
  return (
    <div ref={ref} className={`relative ${dial ? "shrink-0" : ""}`}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          setQ("");
          setOpen(!open);
        }}
        className={`${FIELD} flex items-center gap-2 text-left ${dial ? "w-[92px]" : ""}`}
      >
        <Flag country={value} />
        <span className={`truncate ${value ? "" : "text-[var(--text-dim)]"}`}>{value ? (dial ? value.dial : value.name) : dial ? "+" : "Country"}</span>
        <span className="ml-auto text-[10px] text-[var(--text-muted)]">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-[70] w-[260px] rounded-[2px] border border-[#3A3A38] bg-[#161615] p-2 shadow-[0_18px_40px_rgba(0,0,0,.6)]">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search country…" aria-label="Search country" className={FIELD} />
          <div className="mt-1.5 max-h-[220px] overflow-y-auto">
            {shown.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
                className="flex h-[30px] w-full items-center gap-2 px-1.5 text-left text-[13px] text-[var(--text)] hover:bg-white/[0.06]"
              >
                <Flag country={c} />
                <span className="truncate">{c.name}</span>
                {dial && <span className="ml-auto font-mono text-[11px] text-[var(--text-muted)]">{c.dial}</span>}
              </button>
            ))}
            {!shown.length && <div className="px-1.5 py-2 text-[12px] text-[var(--text-muted)]">No country matches.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/** What the phone field holds: E.164, "" when empty, or null while the number is not complete. */
export type PhoneValue = string | null;

/** Prefix (flag + code) and number. The prefix follows the agency's country until it is chosen by hand. */
export function PhoneField({ initial, country, onChange }: { initial?: string | null; country?: string | null; onChange: (v: PhoneValue) => void }) {
  const [picked, setPicked] = useState<Country | undefined>(() => phoneCountry(initial));
  const [text, setText] = useState(() => (initial ? formatPhone(initial).replace(/^\+\d+\s*/, "") : ""));
  const prefix = picked || countryByName(country);
  const cb = useRef(onChange);
  cb.current = onChange;
  const value: PhoneValue = text.trim() ? toE164(text, prefix?.iso) : "";
  useEffect(() => cb.current(value), [value]);
  return (
    <div>
      <div className="flex gap-1.5">
        <CountryPicker dial label="Phone prefix" value={prefix} onChange={setPicked} />
        <input
          type="tel"
          value={text}
          onChange={(e) => {
            const t = e.target.value;
            // A pasted "+44 …" sets the prefix too
            const full = t.trim().startsWith("+") ? toE164(t) : null;
            if (full) {
              setPicked(phoneCountry(full));
              setText(formatPhone(full).replace(/^\+\d+\s*/, ""));
            } else setText(t.length > text.length && prefix && !t.startsWith("+") ? new AsYouType(prefix.iso).input(t) : t);
          }}
          placeholder="612 34 56 78"
          aria-label="Phone number"
          aria-invalid={value === null}
          className={FIELD}
        />
      </div>
      {value === null && <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">{prefix ? "Number not complete" : "Choose the country prefix"}</p>}
    </div>
  );
}

export const ErrorLine = ({ children }: { children: React.ReactNode }) =>
  children ? (
    <p role="alert" className="text-[12.5px] text-[var(--text)]">
      ⚠ {children}
    </p>
  ) : null;

/** Modal in <body>: inside the page, the site header covers the top of a tall one. */
export const TopModal = (props: ModalProps) => (props.isOpen ? createPortal(<Modal {...props} />, document.body) : null);
