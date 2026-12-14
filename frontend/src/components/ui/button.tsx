import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent-500 text-ink-975 shadow-[0_0_0_1px_rgba(34,211,238,0.35),0_8px_24px_-12px_rgba(6,182,212,0.7)] hover:bg-accent-400 focus-visible:ring-accent-400/50",
  secondary:
    "border border-white/[0.08] bg-white/[0.04] text-slate-100 hover:border-white/[0.14] hover:bg-white/[0.07] focus-visible:ring-white/20",
  ghost:
    "text-slate-300 hover:bg-white/[0.06] hover:text-white focus-visible:ring-white/20",
  outline:
    "border border-accent-500/30 bg-accent-500/[0.04] text-accent-200 hover:border-accent-400/50 hover:bg-accent-500/10 focus-visible:ring-accent-400/40",
  danger:
    "bg-critical-500 text-white hover:bg-critical-400 focus-visible:ring-critical-400/50",
};

const sizes: Record<Size, string> = {
  sm: "h-8 gap-1.5 rounded-md px-2.5 text-xs",
  md: "h-9 gap-2 rounded-lg px-3.5 text-sm",
  lg: "h-11 gap-2 rounded-lg px-5 text-sm",
  icon: "h-9 w-9 rounded-lg",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export function buttonStyles(
  variant: Variant = "secondary",
  size: Size = "md",
  className?: string,
): string {
  return cn(
    "inline-flex shrink-0 items-center justify-center font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-offset-0 disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sizes[size],
    className,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "secondary", size = "md", loading, children, disabled, ...props },
    ref,
  ) => (
    <button
      ref={ref}
      className={buttonStyles(variant, size, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  ),
);
Button.displayName = "Button";
