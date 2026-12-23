import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  BookOpenCheck,
  FileSearch,
  GitCompareArrows,
  LayoutDashboard,
  Scale,
  Settings2,
  ShieldAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import type { AppState } from "@/types";
import { cn, initials } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: (state: AppState) => number | null;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
      {
        to: "/trades",
        label: "Trade Matching",
        icon: GitCompareArrows,
      },
      {
        to: "/documents",
        label: "Document Intelligence",
        icon: FileSearch,
      },
      {
        to: "/exceptions",
        label: "Exceptions",
        icon: ShieldAlert,
        badge: (state) =>
          state.exceptions.filter((item) => item.status !== "resolved").length,
      },
      {
        to: "/confirmations",
        label: "Confirmations",
        icon: BookOpenCheck,
      },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { to: "/analytics", label: "Analytics", icon: Activity },
      { to: "/audit", label: "Audit Logs", icon: Scale },
    ],
  },
  {
    label: "System",
    items: [{ to: "/settings", label: "Settings", icon: Settings2 }],
  },
];

interface SidebarProps {
  state: AppState;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 overflow-hidden">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white text-ink-975 transition group-hover:bg-slate-200">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
          <path
            d="M5 7.5h11.5M9 12h10M5.5 16.5h9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="18.5" cy="7.5" r="1.8" fill="currentColor" />
        </svg>
      </div>
      {!compact ? (
        <div className="min-w-0 text-left">
          <p className="truncate text-[15px] font-semibold tracking-tight text-white">
            TradeSync <span className="text-slate-400">AI</span>
          </p>
          <p className="truncate text-[9px] font-medium uppercase tracking-[0.18em] text-slate-500">
            Post-trade operations
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function Sidebar({
  state,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onMobileClose,
}: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const compact = collapsed && !mobileOpen;

  const handleBrandClick = () => {
    const isDesktop =
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      onToggleCollapsed();
    } else {
      onMobileClose();
      navigate("/");
    }
  };

  return (
    <>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={onMobileClose}
          aria-hidden
        />
      ) : null}
      <motion.aside
        animate={{ width: compact ? 72 : 248 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/[0.07] bg-ink-950",
          "max-lg:z-50 max-lg:transition-transform max-lg:duration-300",
          mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full",
        )}
        aria-label="Primary navigation"
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-white/[0.07]",
            compact ? "justify-center px-2" : "justify-between px-3",
          )}
        >
          <button
            type="button"
            onClick={handleBrandClick}
            className={cn(
              "group flex items-center rounded-lg py-1.5 outline-none transition hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-white/25",
              compact ? "justify-center px-1.5" : "min-w-0 flex-1 px-1.5",
            )}
            aria-label={compact ? "Expand sidebar" : "Collapse navigation"}
            aria-expanded={!compact}
            title={compact ? "Expand sidebar" : "Collapse sidebar"}
          >
            <BrandMark compact={compact} />
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-500 lg:hidden"
            onClick={onMobileClose}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-5 last:mb-0">
              {!compact ? (
                <p className="mb-1.5 px-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                  {group.label}
                </p>
              ) : (
                <div className="mx-auto mb-2 h-px w-6 bg-white/[0.08]" />
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.end
                    ? location.pathname === item.to
                    : location.pathname === item.to ||
                      location.pathname.startsWith(`${item.to}/`);
                  const badgeCount = item.badge ? item.badge(state) : null;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={onMobileClose}
                      title={compact ? item.label : undefined}
                      aria-label={item.label}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-lg text-[13px] font-medium transition-colors",
                        compact ? "h-10 justify-center" : "h-9 px-2.5",
                        active
                          ? "bg-white/[0.08] text-white"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100",
                      )}
                    >
                      {active ? (
                        <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-slate-200" />
                      ) : null}
                      <item.icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition",
                          active
                            ? "text-white"
                            : "text-slate-500 group-hover:text-slate-300",
                        )}
                      />
                      {!compact ? (
                        <>
                          <span className="flex-1 truncate">{item.label}</span>
                          {badgeCount ? (
                            <span className="rounded bg-critical-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-critical-400">
                              {badgeCount}
                            </span>
                          ) : null}
                        </>
                      ) : badgeCount ? (
                        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-critical-400" />
                      ) : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/[0.07] p-2.5">
          {!compact ? (
            <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.06] text-[10px] font-semibold text-slate-200">
                {initials(state.settings.profile.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-medium text-slate-200">
                  {state.settings.profile.name}
                </p>
                <p className="truncate text-[10px] capitalize text-slate-500">
                  {state.settings.profile.role.replace("_", " ")}
                </p>
              </div>
            </div>
          ) : (
            <div
              className="flex justify-center py-1"
              title={state.settings.profile.name}
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.06] text-[10px] font-semibold text-slate-200">
                {initials(state.settings.profile.name)}
              </div>
            </div>
          )}
        </div>
      </motion.aside>
    </>
  );
}
