import {
  ArrowLeftRight,
  Banknote,
  CalendarClock,
  CalendarDays,
  CircleDollarSign,
  FileQuestion,
  FileWarning,
  Hash,
  Repeat,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ExceptionCategory } from "@/types";
import { cn } from "@/lib/utils";

export const CATEGORY_META: Record<
  ExceptionCategory,
  { icon: LucideIcon; color: string; bg: string; short: string }
> = {
  "Price mismatch": {
    icon: CircleDollarSign,
    color: "text-caution-400",
    bg: "bg-caution-500/10 border-caution-500/20",
    short: "Price",
  },
  "Quantity mismatch": {
    icon: Hash,
    color: "text-critical-400",
    bg: "bg-critical-500/10 border-critical-500/20",
    short: "Quantity",
  },
  "Settlement date mismatch": {
    icon: CalendarClock,
    color: "text-accent-300",
    bg: "bg-accent-500/10 border-accent-500/20",
    short: "Settlement",
  },
  "Counterparty mismatch": {
    icon: Users,
    color: "text-[#a78bfa]",
    bg: "bg-[#a78bfa]/10 border-[#a78bfa]/20",
    short: "Counterparty",
  },
  "Missing trade information": {
    icon: FileQuestion,
    color: "text-slate-300",
    bg: "bg-white/[0.05] border-white/[0.1]",
    short: "Missing info",
  },
  "Instrument mismatch": {
    icon: ArrowLeftRight,
    color: "text-[#f472b6]",
    bg: "bg-[#f472b6]/10 border-[#f472b6]/20",
    short: "Instrument",
  },
  "Trade date mismatch": {
    icon: CalendarDays,
    color: "text-positive-300",
    bg: "bg-positive-500/10 border-positive-500/20",
    short: "Trade date",
  },
  "Currency mismatch": {
    icon: Banknote,
    color: "text-caution-300",
    bg: "bg-caution-500/10 border-caution-500/20",
    short: "Currency",
  },
  "Transaction type mismatch": {
    icon: Repeat,
    color: "text-accent-200",
    bg: "bg-accent-500/10 border-accent-500/20",
    short: "Side",
  },
  "Trade reference mismatch": {
    icon: Hash,
    color: "text-slate-300",
    bg: "bg-white/[0.05] border-white/[0.1]",
    short: "Reference",
  },
  "Unmatched confirmation": {
    icon: FileWarning,
    color: "text-critical-300",
    bg: "bg-critical-500/10 border-critical-500/20",
    short: "Unmatched",
  },
};

export function ExceptionCategoryLabel({
  category,
  showIcon = true,
}: {
  category: ExceptionCategory;
  showIcon?: boolean;
}) {
  const meta = CATEGORY_META[category];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
      {showIcon ? (
        <span
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded border",
            meta.bg,
            meta.color,
          )}
        >
          <meta.icon className="h-3 w-3" />
        </span>
      ) : null}
      {category}
    </span>
  );
}
