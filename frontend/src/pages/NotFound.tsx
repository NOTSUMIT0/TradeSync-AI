import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Compass, FileQuestion, Search } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function NotFoundPage() {
  const location = useLocation();

  return (
    <div className="flex min-h-[70vh] items-center justify-center py-10">
      <div className="w-full max-w-lg text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
          <Compass className="h-6 w-6" />
        </span>
        <Badge variant="outline" className="mt-4 font-mono">
          404 · Route not found
        </Badge>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white">
          This workspace view does not exist
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          The requested path{" "}
          <span className="font-mono text-slate-400">{location.pathname}</span>{" "}
          is not part of the TradeSync AI proof of concept. Use the navigation or
          the shortcuts below to return to an operational module.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link to="/" className={buttonStyles("primary", "md")}>
            <ArrowLeft className="h-3.5 w-3.5" /> Operations overview
          </Link>
          <Link to="/trades" className={buttonStyles("secondary", "md")}>
            <Search className="h-3.5 w-3.5" /> Trade matching
          </Link>
          <Link to="/exceptions" className={buttonStyles("secondary", "md")}>
            <FileQuestion className="h-3.5 w-3.5" /> Exception queue
          </Link>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { to: "/documents", label: "Documents" },
            { to: "/confirmations", label: "Confirmations" },
            { to: "/analytics", label: "Analytics" },
            { to: "/audit", label: "Audit logs" },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px] text-slate-400 transition hover:border-white/[0.12] hover:bg-white/[0.04] hover:text-slate-200"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
