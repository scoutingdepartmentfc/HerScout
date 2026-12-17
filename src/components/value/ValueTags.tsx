"use client";

/** SPEC_AGENCIES_VALUE §2: how a value and the BARGAIN tag look in every list. */
import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fmtMoney, fmtRatio, isStaleValue, shownValue, valueSourceText, type ValueFields } from "@/lib/valueDisplay";

const SOURCE_TITLE = { SD: "Soccerdonna", EST: "Estimated by Sponda", EDITED: "Typed by hand in Sponda" } as const;

export function SourceTag({ source }: { source: keyof typeof SOURCE_TITLE }) {
  return (
    <span
      title={SOURCE_TITLE[source]}
      className={`inline-block rounded-[2px] border px-[5px] py-px font-mono text-[9.5px] font-bold leading-[1.3] text-[var(--text-muted)] ${source === "EST" ? "border-[var(--rule-strong)]" : "border-transparent"}`}
    >
      {source}
    </span>
  );
}

const TAG = "inline-block rounded-[2px] bg-[var(--paper)] px-[7px] py-[2px] font-mono text-[10px] font-bold leading-[1.3] tracking-[0.04em] text-[var(--ink)]";
export const BargainBlock = () => <span className={TAG}>BARGAIN</span>;

/** "Performs like players valued around €520k, but her market value is €180k (2.9× less)." */
export function BargainText({ p, name }: { p: ValueFields; name?: string }) {
  return (
    <>
      {name ? <b>{name} </b> : null}
      {name ? "performs" : "Performs"} like players valued around <b>{fmtMoney(p.perfValue)}</b>, but her market value is <b>{fmtMoney(shownValue(p).value)}</b>
      {p.bargain ? ` (${fmtRatio(p.bargain)} less)` : ""}.
    </>
  );
}

/** Tag with its explanation on hover, focus or tap. Drawn in <body>: the table cuts whatever sticks out of it. */
export function BargainTag({ p, name }: { p: ValueFields; name: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  if (!p.bargain) return null;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(12, Math.min(r.right - 330, window.innerWidth - 342));
    setPos(r.bottom + 150 > window.innerHeight ? { left, bottom: window.innerHeight - r.top + 8 } : { left, top: r.bottom + 8 });
  };
  return (
    <>
      <button ref={ref} type="button" className={`${TAG} cursor-help`} onMouseEnter={show} onMouseLeave={() => setPos(null)} onFocus={show} onBlur={() => setPos(null)} onClick={show}>
        BARGAIN
      </button>
      {pos &&
        createPortal(
          <div role="tooltip" style={pos} className="pointer-events-none fixed z-[80] w-[330px] rounded-[3px] border border-[#5A5A57] bg-[#161615] p-3.5 text-left shadow-[0_18px_40px_rgba(0,0,0,.6)]">
            <BargainBlock />
            <p className="mt-2 text-[13.5px] leading-snug text-[var(--text)]">
              <BargainText p={p} name={name} />
            </p>
            <p className="mt-2 font-mono text-[11px] leading-snug text-[var(--text-muted)]">{valueSourceText(p)}</p>
          </div>,
          document.body
        )}
    </>
  );
}

/** Value column: BARGAIN · €180k · EST. */
export function ValueCell({ p, name }: { p: ValueFields; name: string }) {
  const { value, source } = shownValue(p);
  if (!value || !source) return <span className="text-[var(--text-dim)]" title={valueSourceText(p)}>—</span>;
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      <BargainTag p={p} name={name} />
      <span className={isStaleValue(p) ? "text-[var(--text-dim)]" : undefined} title={valueSourceText(p)}>
        {fmtMoney(value)}
      </span>
      <SourceTag source={source} />
    </span>
  );
}

export const VALUE_LEGEND = "SD = Soccerdonna · EST = Estimated by Sponda";
