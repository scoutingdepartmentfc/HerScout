import React from "react";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "destructive" | "pitch";
  size?: "xs" | "sm" | "md" | "lg";
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const sizeStyles = {
      xs: "h-[30px] px-2.5 text-[11px] rounded-[2px]",
      sm: "h-8 px-3 text-[11.5px] rounded-[2px]",
      md: "h-[34px] px-3.5 text-[11.5px] rounded-[2px]",
      lg: "h-[38px] px-5 text-[12px] rounded-[2px]",
    };

    const variantStyles = {
      primary:
        "bg-[var(--paper)] text-[var(--ink)] hover:bg-white border border-[var(--paper)] focus-visible:ring-[var(--text)]",
      secondary:
        "bg-[var(--hi)] text-[var(--text)] hover:border-[var(--text-dim)] border border-[var(--rule-strong)] focus-visible:ring-[var(--text)]",
      outline:
        "bg-transparent text-[var(--text)] hover:border-[var(--text-dim)] border border-[var(--rule-strong)] focus-visible:ring-[var(--text)]",
      ghost:
        "bg-transparent text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--hi)] border border-transparent",
      destructive:
        "bg-transparent text-[var(--alert)] border border-[var(--alert)]/40 hover:bg-[var(--alert)]/10 focus-visible:ring-[var(--alert)]",
      pitch:
        "bg-transparent text-[var(--text)] border border-[var(--rule-strong)] hover:border-[var(--text-dim)]",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-mono font-normal uppercase tracking-[0.04em] transition-colors duration-150 outline-none select-none focus-visible:ring-1 disabled:opacity-50 disabled:cursor-not-allowed",
          sizeStyles[size],
          variantStyles[variant],
          className
        )}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          leftIcon
        )}
        {children}
        {!isLoading && rightIcon}
      </button>
    );
  }
);

Button.displayName = "Button";

