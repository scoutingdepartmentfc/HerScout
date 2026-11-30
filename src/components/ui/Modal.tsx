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
        className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div
        className={cn(
          "relative w-full border border-border border-t-2 border-t-primary bg-card shadow-xl transition-all duration-200 z-10 flex flex-col",
          fullscreen ? "h-screen max-w-none max-h-screen rounded-none border-x-0 border-b-0" : cn("rounded-sm max-h-[90vh]", sizeClasses[size])
        )}
      >
        <div className="flex items-center justify-between border-b border-primary/30 bg-gradient-to-r from-primary/20 to-transparent p-4 shrink-0">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">{title}</h2>
            {description && (
              <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {headerActions}
            <button
              onClick={onClose}
              className="rounded p-1 text-muted-foreground hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-border/60 p-4 bg-navy-950/40 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

