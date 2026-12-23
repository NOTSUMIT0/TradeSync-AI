import { useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppProvider, useApp } from "@/store/AppStore";
import { ToastProvider } from "@/components/ui/toast";
import { AppLayout } from "@/components/layout/AppLayout";
import { OverviewPage } from "@/pages/Overview";
import { TradeMatchingPage } from "@/pages/TradeMatching";
import { TradeDetailPage } from "@/pages/TradeDetail";
import { DocumentIntelligencePage } from "@/pages/DocumentIntelligence";
import { ExceptionsPage } from "@/pages/Exceptions";
import { ExceptionDetailPage } from "@/pages/ExceptionDetail";
import { ConfirmationsPage } from "@/pages/Confirmations";
import { AnalyticsPage } from "@/pages/Analytics";
import { AuditLogsPage } from "@/pages/AuditLogs";
import { SettingsPage } from "@/pages/Settings";
import { AdminPage } from "@/pages/Admin";
import { AuthPage } from "@/pages/Auth";
import { NotFoundPage } from "@/pages/NotFound";

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}

function AppGate() {
  const { state } = useApp();

  if (state.authStatus === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-975 text-slate-300">
        <div className="text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <p className="mt-3 text-xs font-medium text-slate-300">
            Restoring TradeSync session…
          </p>
          <p className="mt-1 text-[10px] text-slate-600">
            Connecting to the operations API
          </p>
        </div>
      </div>
    );
  }

  if (state.authStatus === "unauthenticated") {
    return <AuthPage />;
  }

  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="trades" element={<TradeMatchingPage />} />
          <Route path="trades/:tradeId" element={<TradeDetailPage />} />
          <Route path="documents" element={<DocumentIntelligencePage />} />
          <Route path="exceptions" element={<ExceptionsPage />} />
          <Route path="exceptions/:exceptionId" element={<ExceptionDetailPage />} />
          <Route path="confirmations" element={<ConfirmationsPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="audit" element={<AuditLogsPage />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <ToastProvider>
          <AppGate />
        </ToastProvider>
      </AppProvider>
    </BrowserRouter>
  );
}
