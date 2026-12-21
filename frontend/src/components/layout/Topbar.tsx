import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings2,
  UserRound,
  Scale,
} from "lucide-react";
import type { AppState } from "@/types";
import { cn, initials } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dropdown } from "@/components/ui/dropdown";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { GlobalSearch, NotificationList } from "@/components/layout/GlobalSearch";

const PAGE_META: { match: (path: string) => boolean; title: string; section: string }[] = [
  { match: (path) => path === "/", title: "Operations Overview", section: "Workspace" },
  { match: (path) => path.startsWith("/trades"), title: "Trade Matching", section: "Workspace" },
  { match: (path) => path.startsWith("/documents"), title: "Document Intelligence", section: "Workspace" },
  { match: (path) => path.startsWith("/exceptions"), title: "Exceptions", section: "Workspace" },
  { match: (path) => path.startsWith("/confirmations"), title: "Confirmations", section: "Workspace" },
  { match: (path) => path.startsWith("/analytics"), title: "Analytics", section: "Intelligence" },
  { match: (path) => path.startsWith("/audit"), title: "Audit Logs", section: "Intelligence" },
  { match: (path) => path.startsWith("/settings"), title: "Settings", section: "System" },
];

export function getPageMeta(pathname: string) {
  return (
    PAGE_META.find((item) => item.match(pathname)) ?? {
      title: "TradeSync AI",
      section: "Workspace",
    }
  );
}

interface TopbarProps {
  state: AppState;
  onOpenSidebar: () => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllRead: () => void;
  onLogout: () => void;
}

export function Topbar({
  state,
  onOpenSidebar,
  onMarkNotificationRead,
  onMarkAllRead,
  onLogout,
}: TopbarProps) {
  const location = useLocation();
  const meta = getPageMeta(location.pathname);
  const unread = state.notifications.filter((item) => !item.read).length;
  const [mobileSearch, setMobileSearch] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.06] bg-ink-950/85 px-4 backdrop-blur-xl sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 lg:hidden"
        onClick={onOpenSidebar}
        aria-label="Open navigation"
      >
        <Menu className="h-4 w-4" />
      </Button>

      <div className="min-w-0 lg:w-[214px]">
        <p className="hidden truncate text-[9px] font-medium uppercase tracking-[0.15em] text-slate-600 sm:block">
          {meta.section} /{" "}
          <span className="text-slate-500">{meta.title}</span>
        </p>
        <h1 className="truncate text-[13px] font-semibold text-slate-100 sm:mt-0.5">
          {meta.title}
        </h1>
      </div>

      <div className="hidden flex-1 justify-center px-2 md:flex">
        <GlobalSearch state={state} className="w-full max-w-md" />
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 md:hidden"
          onClick={() => setMobileSearch(true)}
          aria-label="Search workspace"
        >
          <Search className="h-4 w-4" />
        </Button>

        <div className="hidden items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.025] px-2.5 py-1 xl:flex">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-positive-400 opacity-50" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-positive-400" />
          </span>
          <span className="text-[10px] font-medium text-slate-400">
            Matching engine live
          </span>
          <span className="border-l border-white/[0.08] pl-2 font-mono text-[9px] text-slate-600">
            {state.documents.length} docs
          </span>
        </div>

        <Dropdown
          trigger={({ toggle }) => (
            <button
              onClick={toggle}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              aria-label={`Notifications (${unread} unread)`}
            >
              <Bell className="h-4 w-4" />
              {unread > 0 ? (
                <span className="absolute right-1 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-critical-500 px-0.5 font-mono text-[8px] font-semibold text-white">
                  {unread}
                </span>
              ) : null}
            </button>
          )}
          panelClassName="w-[340px]"
        >
          <NotificationList
            state={state}
            onRead={onMarkNotificationRead}
            onReadAll={onMarkAllRead}
          />
        </Dropdown>

        <Dropdown
          trigger={({ toggle }) => (
            <button
              onClick={toggle}
              className="flex items-center gap-2 rounded-lg border border-transparent p-1 pr-1.5 transition hover:border-white/[0.08] hover:bg-white/[0.04]"
              aria-label="User menu"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-accent-500/30 to-slate-700 text-[10px] font-semibold text-accent-100 ring-1 ring-white/10">
                {initials(state.settings.profile.name)}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block text-[11px] font-medium leading-tight text-slate-200">
                  {state.settings.profile.name}
                </span>
                <span className="block text-[9px] leading-tight text-slate-500">
                  {state.settings.profile.role}
                </span>
              </span>
              <ChevronDown className="hidden h-3 w-3 text-slate-500 sm:block" />
            </button>
          )}
          panelClassName="w-60"
        >
          <div className="border-b border-white/[0.06] px-2.5 pb-2.5 pt-1.5">
            <p className="truncate text-xs font-medium text-slate-100">
              {state.settings.profile.name}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {state.settings.profile.email}
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <Badge variant="accent" className="text-[9px] uppercase">
                {state.settings.profile.role}
              </Badge>
              <Badge variant="neutral" className="text-[9px] uppercase">
                API session
              </Badge>
            </div>
          </div>
          <div className="py-1">
            <Link
              to="/settings"
              className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
            >
              <UserRound className="h-3.5 w-3.5 text-slate-500" /> Profile &
              settings
            </Link>
            <Link
              to="/settings"
              className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
            >
              <Settings2 className="h-3.5 w-3.5 text-slate-500" /> Configuration
            </Link>
            <Link
              to="/audit"
              className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
            >
              <Scale className="h-3.5 w-3.5 text-slate-500" /> Audit history
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" /> Sign out
            </button>
          </div>
          <div className="border-t border-white/[0.06] px-2.5 py-2">
            <p className="text-[9px] leading-relaxed text-slate-600">
              Connected to the TradeSync API. Actions are recorded in the
              server audit trail.
            </p>
          </div>
        </Dropdown>
      </div>

      <Dialog
        open={mobileSearch}
        onClose={() => setMobileSearch(false)}
        title="Search workspace"
        description="Jump to a trade, exception or module."
        size="lg"
      >
        <GlobalSearch
          state={state}
          autoFocus
          onNavigate={() => setMobileSearch(false)}
        />
        <div className="mt-4 grid grid-cols-2 gap-2">
          {[
            { to: "/trades", label: "Trade Matching" },
            { to: "/exceptions", label: "Exceptions" },
            { to: "/documents", label: "Documents" },
            { to: "/audit", label: "Audit Logs" },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileSearch(false)}
              className={cn(
                "rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white",
              )}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </Dialog>
    </header>
  );
}
