"use client";

/** Profile header (15a, 15c): VALUE €180k EST BARGAIN, and the popover that explains each figure. */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BTN_TEXT, LABEL, useDismiss } from "@/components/agencies/bits";
import { fmtMoney, isStaleValue, shownValue, valueSourceText, type ValueFields } from "@/lib/valueDisplay";
import { BargainBlock, BargainText, SourceTag } from "./ValueTags";

type Comparable = { id: string; name: string; value: number };
type ValueData = ValueFields & { comparables: { market: Comparable[]; performance: Comparable[] }; computedAt: string | null };

export function ValueLine({ playerId, marketValue }: { playerId: string; marketValue?: number | null }) {
  const [data, setData] = useState<ValueData | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLDivElement>(null);

  // `marketValue` in the list: typed by hand in the profile → ask again
  const load = useCallback(() => {
    let off = false;
    setFailed(false);
    fetch(`/api/players/${encodeURIComponent(playerId)}/value`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => !off && setData(d), () => !off && setFailed(true));
    return () => {
      off = true;
    };
  }, [playerId, marketValue]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setData(null);
    setOpen(false);
    return load();
  }, [load]);

  const shown = data ? shownValue(data) : null;
  return (
    <div ref={line} className="mt-2 flex min-h-[30px] flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]">
      <span className={LABEL}>Value</span>
      {failed ? (
        <button type="button" onClick={load} className={BTN_TEXT}>
          {marketValue ? `${fmtMoney(marketValue)} · ` : ""}Could not load · Retry
        </button>
      ) : !data || !shown ? (
        <span className="text-[var(--text-dim)]">{marketValue ? fmtMoney(marketValue) : "…"}</span>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          title={valueSourceText(data)}
          className={`inline-flex items-center gap-2 rounded-[2px] border px-1.5 py-0.5 ${open ? "border-[var(--paper)]" : "border-transparent hover:border-[var(--rule-strong)]"}`}
        >
          <span className={`font-semibold ${!shown.value || isStaleValue(data) ? "text-[var(--text-dim)]" : "text-[var(--text)]"}`}>{fmtMoney(shown.value)}</span>
          {shown.source && <SourceTag source={shown.source} />}
          {data.bargain ? <BargainBlock /> : null}
        </button>
      )}
      {open && data && <ValuePopover anchor={line} data={data} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ValuePopover({ anchor, data, onClose }: { anchor: React.RefObject<HTMLDivElement>; data: ValueData; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [view, setView] = useState<"value" | "how" | "all">("value");
  useDismiss(true, onClose, box, anchor);

  // In <body>, under the line: the header cuts whatever sticks out of it
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + window.scrollY + 6, left: Math.max(12, Math.min(r.left, window.innerWidth - 552)) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);
  if (!pos) return null;

  const { value, source } = shownValue(data);
  // "Valued like" backs the performance value; without one, the players behind the estimate
  const like = data.comparables.performance.length ? data.comparables.performance : data.comparables.market;
  const list = (title: string, items: Comparable[]) =>
    items.length > 0 && (
      <div>
        <div className={`${LABEL} mb-1.5`}>{title}</div>
        <ul className="divide-y divide-[var(--rule)]">
          {items.map((c) => (
            <li key={c.id}>
              <Link href={`/players/${c.id}`} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px] hover:underline">
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 font-mono text-[11.5px] text-[var(--text-muted)]">{fmtMoney(c.value)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label="Value"
      style={{ top: pos.top, left: pos.left }}
      className="absolute z-[60] w-[540px] max-w-[calc(100vw-24px)] rounded-[3px] border border-[#3A3A38] bg-[#161615] p-4 text-[var(--text)] shadow-[0_18px_40px_rgba(0,0,0,.6)] print:hidden"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="font-mono text-[12px] uppercase tracking-[0.05em]">{view === "how" ? "How is this calculated" : view === "all" ? "Comparable players" : "Value"}</span>
        <span className="flex items-center gap-3">
          <button type="button" onClick={() => setView(view === "value" ? "how" : "value")} className={BTN_TEXT}>
            {view === "value" ? "? How is this calculated" : "← Back"}
          </button>
          <button type="button" onClick={onClose} aria-label="Close" className={BTN_TEXT}>
            ✕
          </button>
        </span>
      </div>

      {view === "how" ? (
        <div className="space-y-2.5 text-[13px] leading-relaxed text-[var(--text-muted)]">
          <p>
            <b className="text-[var(--text)]">Market value.</b> Soccerdonna&apos;s figure when it has one (SD). When it does not, Sponda estimates it (EST) from the 10 most similar players who do have a value: same position, and close in World score, age, club level, share of minutes, senior caps and contract. The range is the middle half of those 10 values.
          </p>
          <p>
            <b className="text-[var(--text)]">How far off it can be.</b> Tested on players whose value is known, the typical error is about a third. It is larger for the most expensive players, whose estimate tends to be too low. Use it as a guide, not as a price.
          </p>
          <p>
            <b className="text-[var(--text)]">Performance value.</b> What players with a similar League score, World score, age and position are usually worth. Club, caps and contract are left out on purpose.
          </p>
          <p>
            <b className="text-[var(--text)]">Bargain.</b> Her performance value is well above her market value, with a good League score and enough minutes this season. In leagues with hardly any Soccerdonna values, estimated players are never tagged: the estimate cannot be checked there.
          </p>
        </div>
      ) : view === "all" ? (
        <div className="grid max-h-[340px] gap-5 overflow-y-auto sm:grid-cols-2">
          {list("Market value · most similar", data.comparables.market)}
          {list("Performance value · most similar", data.comparables.performance)}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-5">
            <div>
              <div className={LABEL}>Market value</div>
              <div className="mt-1 flex items-center gap-2">
                <span className={`font-num text-[30px] leading-tight ${isStaleValue(data) ? "text-[var(--text-dim)]" : ""}`}>{fmtMoney(value)}</span>
                {source && <SourceTag source={source} />}
              </div>
              <p className="mt-1 font-mono text-[11px] uppercase leading-snug text-[var(--text-muted)]">
                {source === "EST" ? `Range ${fmtMoney(data.valueLow)}–${fmtMoney(data.valueHigh)} · Soccerdonna: no value` : valueSourceText(data)}
              </p>
            </div>
            <div>
              <div className={LABEL}>Performance value</div>
              <div className="mt-1 font-num text-[30px] leading-tight">{fmtMoney(data.perfValue)}</div>
              <p className="mt-1 font-mono text-[11px] uppercase leading-snug text-[var(--text-muted)]">
                {data.perfValue ? "From her rating, age and position" : "Needs a rating, her age and her position"}
              </p>
            </div>
          </div>
          {data.bargain ? (
            <p className="mt-4 border-t border-[var(--rule)] pt-3.5 text-[13.5px] leading-relaxed">
              <span className="mr-2">
                <BargainBlock />
              </span>
              <BargainText p={data} />
            </p>
          ) : null}
          {like.length > 0 && (
            <p className={`${data.bargain ? "mt-3" : "mt-4 border-t border-[var(--rule)] pt-3.5"} font-mono text-[11px] uppercase leading-relaxed text-[var(--text-muted)]`}>
              Valued like ·{" "}
              {like.slice(0, 3).map((c) => (
                <React.Fragment key={c.id}>
                  <Link href={`/players/${c.id}`} className="hover:text-[var(--text)]">
                    {c.name} {fmtMoney(c.value)}
                  </Link>
                  {" · "}
                </React.Fragment>
              ))}
              <button type="button" onClick={() => setView("all")} className="uppercase text-[var(--text)] underline underline-offset-2">
                +{like.length - 3} more
              </button>
            </p>
          )}
        </>
      )}
    </div>,
    document.body
  );
}
