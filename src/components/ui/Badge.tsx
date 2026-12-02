import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "secondary" | "success" | "warning" | "destructive" | "outline" | "tier-a" | "tier-b" | "tier-c";
  size?: "sm" | "md";
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant = "default",
  size = "md",
  children,
  ...props
}) => {
  const sizeStyles = {
    sm: "px-1.5 py-0.5 text-[11px] font-mono tracking-[0.04em] uppercase",
    md: "px-2.5 py-1 text-[11.5px] font-mono tracking-[0.04em] uppercase",
  };

  const variantStyles = {
    default: "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]",
    secondary: "bg-transparent text-[var(--text-muted)] border-[var(--rule-strong)]",
    success: "bg-transparent text-[var(--text)] border-[var(--rule-strong)]",
    warning: "bg-transparent text-[var(--text)] border-[var(--rule-strong)]",
    destructive: "bg-transparent text-[var(--alert)] border-[var(--alert)]/50",
    outline: "bg-transparent text-[var(--text-muted)] border-[var(--rule-strong)]",
    "tier-a": "bg-[#EDEBE6] text-[#0C0C0C] border-[#EDEBE6] font-bold",
    "tier-b": "bg-[#A4A29E] text-[#0C0C0C] border-[#A4A29E] font-bold",
    "tier-c": "bg-[#646360] text-[#EDEBE6] border-[#646360] font-bold",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[2px] border",
        sizeStyles[size],
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};

