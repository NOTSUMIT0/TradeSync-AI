import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings2,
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

  const engineState = state.error
    ? { label: "Matching engine offline", dot: "bg-critical-400", text: "text-critical-300" }
    : state.loading
      ? { label: "Syncing matching engine", dot: "bg-caution-400", text: "text-slate-400" }
      : { label: "Matching engine live", dot: "bg-positive-400", text: "text-slate-400" };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.07] bg-ink-950 px-4 sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 lg:hidden"
        onClick={onOpenSidebar}
        aria-label="Open navigation"
      >
        <Menu className="h-4 w-4" />
      </Button>

      <p className="hidden shrink-0 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-600 lg:block">
        {meta.section}
      </p>

      <div className="hidden flex-1 justify-center px-2 lg:flex">
        <GlobalSearch state={state} className="w-full max-w-md" />
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 lg:hidden"
          onClick={() => setMobileSearch(true)}
          aria-label="Search workspace"
        >
          <Search className="h-4 w-4" />
        </Button>

        {/* Single global matching-engine status indicator. */}
        <div
          className="hidden items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 py-1 md:flex"
          role="status"
          aria-live="polite"
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", engineState.dot)} />
          <span className={cn("text-[10px] font-medium", engineState.text)}>
            {engineState.label}
          </span>
          <span className="border-l border-white/[0.1] pl-2 font-mono text-[9px] text-slate-600">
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
          panelClassName="w-[360px]"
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
              className="flex items-center gap-2 rounded-lg border border-transparent p-1 pr-1.5 transition hover:border-white/[0.1] hover:bg-white/[0.04]"
              aria-label="User menu"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.08] text-[10px] font-semibold text-slate-200">
                {initials(state.settings.profile.name)}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block text-[11px] font-medium leading-tight text-slate-200">
                  {state.settings.profile.name}
                </span>
                <span className="block text-[9px] capitalize leading-tight text-slate-500">
                  {state.settings.profile.role.replace("_", " ")}
                </span>
              </span>
              <ChevronDown className="hidden h-3 w-3 text-slate-500 sm:block" />
            </button>
          )}
          panelClassName="w-60"
        >
          <div className="border-b border-white/[0.07] px-2.5 pb-2.5 pt-1.5">
            <p className="truncate text-xs font-medium text-slate-100">
              {state.settings.profile.name}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {state.settings.profile.email}
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <Badge variant="accent" className="text-[9px] uppercase">
                {state.settings.profile.role.replace("_", " ")}
              </Badge>
            </div>
          </div>
          <div className="py-1">
            <Link
              to="/settings"
              className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
            >
              <Settings2 className="h-3.5 w-3.5 text-slate-500" /> Settings
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" /> Sign out
            </button>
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
      </Dialog>
    </header>
  );
}
