import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent-500 text-ink-975 hover:bg-accent-400 focus-visible:ring-white/40",
  secondary:
    "border border-white/[0.1] bg-white/[0.03] text-slate-100 hover:border-white/[0.18] hover:bg-white/[0.07] focus-visible:ring-white/25",
  ghost:
    "text-slate-400 hover:bg-white/[0.06] hover:text-white focus-visible:ring-white/20",
  outline:
    "border border-white/[0.14] bg-transparent text-slate-200 hover:border-white/[0.26] hover:bg-white/[0.05] hover:text-white focus-visible:ring-white/25",
  danger:
    "bg-critical-500 text-white hover:bg-critical-600 focus-visible:ring-critical-400/50",
};

const sizes: Record<Size, string> = {
  sm: "h-8 gap-1.5 rounded-md px-2.5 text-xs",
  md: "h-9 gap-2 rounded-lg px-3.5 text-[13px]",
  lg: "h-10 gap-2 rounded-lg px-4 text-sm",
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
