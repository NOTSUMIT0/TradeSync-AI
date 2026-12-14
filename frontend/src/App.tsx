import { useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AppProvider } from "@/store/AppStore";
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
import { NotFoundPage } from "@/pages/NotFound";

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <ToastProvider>
          <ScrollToTop />
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="trades" element={<TradeMatchingPage />} />
              <Route path="trades/:tradeId" element={<TradeDetailPage />} />
              <Route
                path="documents"
                element={<DocumentIntelligencePage />}
              />
              <Route path="exceptions" element={<ExceptionsPage />} />
              <Route
                path="exceptions/:exceptionId"
                element={<ExceptionDetailPage />}
              />
              <Route path="confirmations" element={<ConfirmationsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="audit" element={<AuditLogsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </ToastProvider>
      </AppProvider>
    </BrowserRouter>
  );
}
