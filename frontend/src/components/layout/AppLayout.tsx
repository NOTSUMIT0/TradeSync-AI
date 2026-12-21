import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Loader2, RefreshCw, X } from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { cn } from "@/lib/utils";

const SIDEBAR_KEY = "tradesync-ai:sidebar-collapsed";

export function AppLayout() {
  const { state, actions } = useApp();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, String(collapsed));
    } catch {
      // Ignore storage failures in restricted browser modes.
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [mobileOpen]);

  const animations = state.settings.application.animations;

  return (
    <div className="relative min-h-screen bg-ink-975 text-slate-200">
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_-10%,rgba(14,116,144,0.14),transparent_70%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_45%_40%_at_100%_0%,rgba(56,189,248,0.055),transparent_65%)]" />
        <div className="absolute inset-0 opacity-[0.35] [background-image:linear-gradient(rgba(148,163,184,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.035)_1px,transparent_1px)] [background-size:56px_56px]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent-500/20 to-transparent" />
      </div>

      <Sidebar
        state={state}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      <div
        className={cn(
          "relative z-10 flex min-h-screen flex-col transition-[padding] duration-200",
          collapsed ? "lg:pl-[76px]" : "lg:pl-[248px]",
        )}
      >
        <Topbar
          state={state}
          onOpenSidebar={() => setMobileOpen(true)}
          onMarkNotificationRead={actions.markNotificationRead}
          onMarkAllRead={actions.markAllNotificationsRead}
          onLogout={actions.logout}
        />
        {state.error ? (
          <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-3 border-b border-critical-500/20 bg-critical-500/[0.07] px-4 py-2.5 text-[11px] text-critical-200 sm:px-6 lg:px-8">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1">
              API error: {state.error}
            </span>
            <button
              type="button"
              onClick={() => void actions.refresh().catch(() => undefined)}
              className="inline-flex items-center gap-1 rounded border border-critical-500/30 px-2 py-1 text-[10px] transition hover:bg-critical-500/10"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
            <button
              type="button"
              onClick={actions.clearError}
              aria-label="Dismiss API error"
              className="rounded p-1 text-critical-300/70 transition hover:text-critical-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
        {state.loading ? (
          <div className="mx-auto flex w-full max-w-[1600px] items-center gap-2 border-b border-accent-500/10 bg-accent-500/[0.04] px-4 py-2 text-[10px] text-accent-200 sm:px-6 lg:px-8">
            <Loader2 className="h-3 w-3 animate-spin" /> Syncing workspace with API…
          </div>
        ) : null}
        <main className="flex-1">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={animations ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={animations ? { opacity: 0, y: -4 } : undefined}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 border-t border-white/[0.04] px-4 py-4 text-[10px] text-slate-600 sm:px-6 lg:px-8">
          <span>
            TradeSync AI · Post-trade operations workspace
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-positive-400" />
            API session · server-backed workspace
          </span>
        </footer>
      </div>
    </div>
  );
}
