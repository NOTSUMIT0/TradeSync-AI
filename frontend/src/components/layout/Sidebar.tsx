import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BookOpenCheck,
  FileSearch,
  GitCompareArrows,
  LayoutDashboard,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import type { AppState } from "@/types";
import { cn } from "@/lib/utils";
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
      <div
        className={cn(
          "min-w-0 whitespace-nowrap text-left transition-all duration-200",
          compact ? "w-0 opacity-0" : "w-auto opacity-100",
        )}
      >
        <p className="truncate text-[15px] font-semibold tracking-tight text-white">
          TradeSync <span className="text-slate-400">AI</span>
        </p>
        <p className="truncate text-[9px] font-medium uppercase tracking-[0.18em] text-slate-500">
          Post-trade operations
        </p>
      </div>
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
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 lg:hidden",
          mobileOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        )}
        onClick={onMobileClose}
        aria-hidden
      />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col overflow-hidden border-r border-white/[0.07] bg-ink-950 will-change-transform",
          "transition-[width,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          compact ? "lg:w-[72px]" : "lg:w-[248px]",
          mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full",
        )}
        aria-label="Primary navigation"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.07] px-3">
          <button
            type="button"
            onClick={handleBrandClick}
            className="group flex min-w-0 flex-1 items-center rounded-lg px-2 py-1.5 outline-none transition hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-white/25"
            aria-label={compact ? "Expand sidebar" : "Collapse navigation"}
            aria-expanded={!compact}
            title={compact ? "Expand sidebar" : "Collapse navigation"}
          >
            <BrandMark compact={compact} />
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 text-slate-500 lg:hidden"
            onClick={onMobileClose}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav className="scrollbar-thin flex-1 overflow-x-hidden overflow-y-auto px-2 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-5 last:mb-0">
              <div className="mb-1.5 flex h-4 items-center px-2.5">
                {!compact ? (
                  <p className="truncate text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                    {group.label}
                  </p>
                ) : (
                  <div className="mx-auto h-px w-6 bg-white/[0.08]" />
                )}
              </div>
              <div className="space-y-0.5">
                {group.items
                  .filter(
                    (item) =>
                      !item.adminOnly || state.currentUser?.role === "admin",
                  )
                  .map((item) => {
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
                        "group relative flex h-9 items-center gap-3 overflow-hidden rounded-lg px-5 text-[13px] font-medium transition-colors",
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
                      <span
                        className={cn(
                          "flex-1 truncate whitespace-nowrap transition-opacity duration-150",
                          compact ? "opacity-0" : "opacity-100",
                        )}
                      >
                        {item.label}
                      </span>
                      {!compact && badgeCount ? (
                        <span className="shrink-0 rounded bg-critical-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-critical-400">
                          {badgeCount}
                        </span>
                      ) : compact && badgeCount ? (
                        <span className="absolute right-2.5 top-2 h-1.5 w-1.5 rounded-full bg-critical-400" />
                      ) : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
