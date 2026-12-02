"use client";

import { ModalPortal } from "./ModalPortal";
import React, { useEffect, useState } from "react";
import { Maximize2, X } from "lucide-react";

type TagTone = "green" | "amber" | "blue" | "purple" | "red";

const TAG_STYLES: Record<TagTone, React.CSSProperties> = {
  green: { background: "transparent", color: "#8A8A86", borderColor: "#2E2E2C" },
  amber: { background: "transparent", color: "#8A8A86", borderColor: "#2E2E2C" },
  blue: { background: "transparent", color: "#8A8A86", borderColor: "#2E2E2C" },
  purple: { background: "transparent", color: "#8A8A86", borderColor: "#2E2E2C" },
  red: { background: "transparent", color: "#8A8A86", borderColor: "#2E2E2C" },
};

interface ExpandableCardProps {
  title: string;
  tag?: string;
  tagTone?: TagTone;
  subtitle?: string;
  headerRight?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onCardClick?: () => void;
  expandedContent?: React.ReactNode;
  hideExpand?: boolean;
  children: React.ReactNode;
}

export const ExpandableCard: React.FC<ExpandableCardProps> = ({
  title,
  tag,
  tagTone = "green",
  subtitle,
  headerRight,
  className = "",
  style,
  onCardClick,
  expandedContent,
  hideExpand = false,
  children,
}) => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  return (
    <>
      <div
        onClick={onCardClick}
        style={style}
        className={`pn px-4 py-3.5 relative flex flex-col min-h-0 ${className}`}
      >
        <div className="flex items-center gap-2 mb-2.5 shrink-0">
          <span className="s1-title whitespace-nowrap">
            {title}
          </span>
          {tag && (
            <span
              style={TAG_STYLES[tagTone]}
              className="font-mono text-[11px] font-normal tracking-[0.04em] px-1.5 py-[2px] rounded-[2px] border uppercase whitespace-nowrap"
            >
              {tag}
            </span>
          )}
          {subtitle && (
            <span className="font-mono text-[11px] text-[var(--text-muted)] truncate ml-1 uppercase">{subtitle}</span>
          )}
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {headerRight}
            {!hideExpand && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(true);
                }}
                title={`Expand ${title}`}
                className="w-6 h-6 rounded-[2px] border border-transparent hover:border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      </div>

      {expanded && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
          onClick={() => setExpanded(false)}
        >
          <div
            className="s1-card w-full max-w-5xl max-h-[88vh] flex flex-col p-5 shadow-2xl border-[#3b6ff5]/40"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 pb-3 mb-3 border-b border-[#1c2a45] shrink-0">
              <span className="s1-title text-sm text-[#e6edf7]">{title}</span>
              {tag && (
                <span
                  style={TAG_STYLES[tagTone]}
                  className="text-[10px] font-bold tracking-[0.06em] px-2 py-0.5 rounded border uppercase"
                >
                  {tag}
                </span>
              )}
              {subtitle && <span className="text-xs text-[#8796b3]">{subtitle}</span>}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="ml-auto w-7 h-7 rounded-md border border-[#1c2a45] bg-[#0b1426] hover:bg-[#1c2a45] text-[#8796b3] hover:text-white flex items-center justify-center"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0 pr-1">
              {expandedContent || children}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
};
