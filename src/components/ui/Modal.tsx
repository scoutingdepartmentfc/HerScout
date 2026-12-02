"use client";

import React, { useEffect } from "react";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headerActions?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "2xl" | "screen";
  fullscreen?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  headerActions,
  size = "md",
  fullscreen = false,
}) => {
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleEscape);
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sizeClasses = {
    sm: "max-w-md",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
    "2xl": "max-w-[94vw] xl:max-w-[1320px]",
    screen: "max-w-[96vw] h-[94vh] max-h-[94vh]",
  };

  return (
    <div className={cn("fixed inset-0 z-50 flex items-center justify-center", fullscreen ? "p-0" : "p-4")}>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div
        className={cn(
          "relative w-full border border-[var(--panel-border)] bg-[#0C0C0C] shadow-2xl transition-all duration-200 z-10 flex flex-col",
          fullscreen ? "h-screen max-w-none max-h-screen border-0" : cn("max-h-[92vh]", sizeClasses[size])
        )}
      >
        <div className="flex items-center justify-between border-b border-[var(--rule)] bg-[#0C0C0C] px-6 py-4 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.03em] text-[var(--text)] leading-none">
              {title}
            </h2>
            {description && (
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] mt-1">
                {description}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {headerActions}
            <button
              onClick={onClose}
              className="p-1.5 text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-6 py-5 overflow-y-auto flex-1 bg-[#0C0C0C]">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[var(--rule)] px-6 py-3.5 bg-[#0C0C0C] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

