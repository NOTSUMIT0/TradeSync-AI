import { NavLink, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  BookOpenCheck,
  ChevronsLeft,
  ChevronsRight,
  FileSearch,
  GitCompareArrows,
  LayoutDashboard,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import type { AppState } from "@/types";
import { cn, initials } from "@/lib/utils";
import { getKpis } from "@/lib/selectors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  adminOnly?: boolean;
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
    items: [
      {
        to: "/admin",
        label: "Admin",
        icon: ShieldCheck,
        adminOnly: true,
      },
      { to: "/settings", label: "Settings", icon: Settings2 },
    ],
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
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent-400 to-accent-600 shadow-[0_4px_16px_-4px_rgba(8,145,178,0.8)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
          <path
            d="M5 7.5h11.5M9 12h10M5.5 16.5h9"
            fill="none"
            stroke="#04141c"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="18.5" cy="7.5" r="1.8" fill="#04141c" />
        </svg>
      </div>
      {!compact ? (
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold tracking-tight text-white">
            TradeSync <span className="text-accent-400">AI</span>
          </p>
          <p className="truncate text-[9px] font-medium uppercase tracking-[0.18em] text-slate-500">
            Post-trade intelligence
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
  const kpis = getKpis(state);

  return (
    <>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-ink-975/70 backdrop-blur-sm lg:hidden"
          onClick={onMobileClose}
          aria-hidden
        />
      ) : null}
      <motion.aside
        animate={{ width: collapsed ? 76 : 248 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/[0.06] bg-ink-975/95 backdrop-blur-xl",
          "max-lg:z-50 max-lg:w-[264px] max-lg:transition-transform max-lg:duration-300",
          mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full",
        )}
        aria-label="Primary navigation"
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-white/[0.06]",
            collapsed ? "justify-center px-3" : "justify-between px-4",
          )}
        >
          <NavLink to="/" onClick={onMobileClose} aria-label="TradeSync AI home">
            <BrandMark compact={collapsed} />
          </NavLink>
          {!collapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="hidden h-7 w-7 text-slate-500 lg:inline-flex"
              onClick={onToggleCollapsed}
              aria-label="Collapse sidebar"
            >
              <ChevronsLeft className="h-4 w-4" />
            </Button>
          ) : null}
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

        <nav className="scrollbar-thin flex-1 overflow-y-auto px-2.5 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-5 last:mb-0">
              {!collapsed ? (
                <p className="mb-1.5 px-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                  {group.label}
                </p>
              ) : (
                <div className="mx-auto mb-2 h-px w-6 bg-white/[0.06]" />
              )}
              <div className="space-y-0.5">
                {group.items
                  .filter(
                    (item) =>
                      !item.adminOnly || state.currentUser?.role === "admin",
                  )
                  .map((item) => {
                  const active =
                    item.end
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
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-lg text-[13px] font-medium transition-colors",
                        collapsed ? "h-10 justify-center" : "h-9 px-2.5",
                        active
                          ? "bg-gradient-to-r from-accent-500/[0.12] to-transparent text-white"
                          : "text-slate-400 hover:bg-white/[0.035] hover:text-slate-100",
                      )}
                    >
                      {active ? (
                        <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-accent-400 shadow-[0_0_10px_rgba(34,211,238,0.6)]" />
                      ) : null}
                      <item.icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition",
                          active
                            ? "text-accent-300"
                            : "text-slate-500 group-hover:text-slate-300",
                        )}
                      />
                      {!collapsed ? (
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

          {!collapsed ? (
            <div className="mt-2 rounded-lg border border-accent-500/15 bg-gradient-to-br from-accent-500/[0.07] to-transparent p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-accent-300">
                <Sparkles className="h-3 w-3" /> AI matching online
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                {kpis.matchRate.toFixed(1)}% auto-match rate across{" "}
                {kpis.totalProcessed} processed trades.
              </p>
            </div>
          ) : null}
        </nav>

        <div className="shrink-0 border-t border-white/[0.06] p-2.5">
          {!collapsed ? (
            <div className="mb-2 flex items-center justify-between rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
              <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-positive-400" />
                Environment
              </span>
              <Badge variant="accent" className="px-1.5 py-0 text-[9px] uppercase tracking-wide">
                API session
              </Badge>
            </div>
          ) : null}
          <NavLink
            to="/settings"
            onClick={onMobileClose}
            className={cn(
              "flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.025] transition hover:bg-white/[0.05]",
              collapsed ? "justify-center p-2" : "p-2",
            )}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-slate-600 to-slate-800 text-[10px] font-semibold text-white ring-1 ring-white/10">
              {initials(state.settings.profile.name)}
            </div>
            {!collapsed ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-medium text-slate-200">
                  {state.settings.profile.name}
                </p>
                <p className="truncate text-[10px] text-slate-500">
                  {state.settings.profile.role}
                </p>
              </div>
            ) : null}
            {!collapsed ? (
              <ChevronsRight className="h-3.5 w-3.5 rotate-180 text-slate-600" />
            ) : null}
          </NavLink>
          {collapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="mt-1.5 h-8 w-8 text-slate-500"
              onClick={onToggleCollapsed}
              aria-label="Expand sidebar"
            >
              <ChevronsRight className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </motion.aside>
    </>
  );
}
