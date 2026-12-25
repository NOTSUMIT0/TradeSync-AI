import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import {
  AlertOctagon,
  ArrowRight,
  Check,
  CheckCheck,
  GitCompareArrows,
  Search,
} from "lucide-react";
import type { AppState } from "@/types";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import { getExceptionViews, getTradeRows } from "@/lib/selectors";

interface GlobalSearchProps {
  state: AppState;
  autoFocus?: boolean;
  onNavigate?: () => void;
  className?: string;
}

export function GlobalSearch({
  state,
  autoFocus = false,
  onNavigate,
  className,
}: GlobalSearchProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const trades = useMemo(() => getTradeRows(state), [state]);
  const exceptions = useMemo(() => getExceptionViews(state), [state]);

  const q = query.trim().toLowerCase();
  const tradeResults = useMemo(() => {
    if (q.length < 2) return [];
    return trades
      .filter(
        (row) =>
          row.internalTrade.tradeId.toLowerCase().includes(q) ||
          row.internalTrade.instrument.name.toLowerCase().includes(q) ||
          row.internalTrade.instrument.ticker.toLowerCase().includes(q) ||
          row.internalTrade.counterparty.toLowerCase().includes(q) ||
          row.confirmation?.confirmationRef.toLowerCase().includes(q),
      )
      .slice(0, 5);
  }, [q, trades]);
  const exceptionResults = useMemo(() => {
    if (q.length < 2) return [];
    return exceptions
      .filter(
        (exception) =>
          exception.id.toLowerCase().includes(q) ||
          (exception.internalTrade?.tradeId ?? "").toLowerCase().includes(q) ||
          exception.tradeReference?.toLowerCase().includes(q) ||
          exception.category.toLowerCase().includes(q) ||
          (exception.internalTrade?.counterparty ?? "")
            .toLowerCase()
            .includes(q) ||
          exception.counterpartyName.toLowerCase().includes(q),
      )
      .slice(0, 4);
  }, [exceptions, q]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const navigate = () => {
    setQuery("");
    setOpen(false);
    onNavigate?.();
  };

  const showResults = open && q.length >= 2;
  const noResults =
    showResults && tradeResults.length === 0 && exceptionResults.length === 0;

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
        <input
          ref={inputRef}
          value={query}
          autoFocus={autoFocus}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Search trades, exceptions, counterparties…"
          aria-label="Global search"
          className="h-9 w-full rounded-lg border border-white/[0.08] bg-ink-975/60 pl-9 pr-12 text-xs text-slate-200 outline-none transition placeholder:text-slate-600 focus:border-white/25 focus:bg-ink-975 focus:ring-2 focus:ring-white/10"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-sans text-[9px] text-slate-500 sm:block">
          ⌘K
        </kbd>
      </div>

      {open ? (
        <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-full min-w-[340px] overflow-hidden rounded-lg border border-white/[0.1] bg-ink-850 shadow-popover animate-fade-up">
          {!showResults ? (
            <div className="px-4 py-5 text-center">
              <p className="text-xs text-slate-400">
                Search trades, exceptions and counterparties
              </p>
              <p className="mt-1 text-[10px] text-slate-600">
                Enter at least two characters. Use Ctrl+K to focus search.
              </p>
            </div>
          ) : noResults ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No results for “{query}”.
              <p className="mt-1 text-[11px] text-slate-600">
                Try a trade ID, counterparty, instrument or exception ID.
              </p>
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto p-2">
              {tradeResults.length > 0 ? (
                <>
                  <p className="px-2 py-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-600">
                    Trades
                  </p>
                  {tradeResults.map((row) => (
                    <Link
                      key={row.internalTrade.id}
                      to={`/trades/${row.internalTrade.id}`}
                      onClick={navigate}
                      className="flex items-center gap-2.5 rounded-md px-2 py-2 transition hover:bg-white/[0.05]"
                    >
                      <GitCompareArrows className="h-3.5 w-3.5 text-slate-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-slate-200">
                          {row.internalTrade.tradeId}
                          <span className="ml-2 text-[11px] font-normal text-slate-500">
                            {row.internalTrade.instrument.ticker}
                          </span>
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {row.internalTrade.counterparty} ·{" "}
                          {row.internalTrade.instrument.name}
                        </p>
                      </div>
                      <span className="font-mono text-[10px] text-slate-600">
                        {row.confirmation?.confirmationRef ?? "No conf."}
                      </span>
                    </Link>
                  ))}
                </>
              ) : null}
              {exceptionResults.length > 0 ? (
                <>
                  <p className="mt-1 px-2 py-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-600">
                    Exceptions
                  </p>
                  {exceptionResults.map((exception) => (
                    <Link
                      key={exception.id}
                      to={`/exceptions/${exception.id}`}
                      onClick={navigate}
                      className="flex items-center gap-2.5 rounded-md px-2 py-2 transition hover:bg-white/[0.05]"
                    >
                      <AlertOctagon className="h-3.5 w-3.5 text-critical-400/80" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-slate-200">
                          {exception.id}
                          <span className="ml-2 text-[11px] font-normal text-slate-500">
                            {exception.category}
                          </span>
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {exception.tradeReference ?? "Unmatched confirmation"} ·{" "}
                          {exception.counterpartyName}
                        </p>
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {exception.status.replace("_", " ")}
                      </span>
                    </Link>
                  ))}
                </>
              ) : null}
            </div>
          )}
          <div className="flex items-center justify-between border-t border-white/[0.07] bg-ink-975/50 px-3 py-2 text-[10px] text-slate-600">
            <span>
              Search across {trades.length} trades and {exceptions.length}{" "}
              exceptions
            </span>
            <span className="font-mono">ESC</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function NotificationList({
  state,
  onRead,
  onReadAll,
  onNavigate,
}: {
  state: AppState;
  onRead: (id: string) => void;
  onReadAll: () => void;
  onNavigate?: () => void;
}) {
  const unread = state.notifications.filter((item) => !item.read).length;
  return (
    <div className="flex w-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3.5 py-2.5">
        <div>
          <p className="text-xs font-semibold text-slate-100">Notifications</p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            {unread > 0
              ? `${unread} unread · ${state.notifications.length} total`
              : `All caught up · ${state.notifications.length} in history`}
          </p>
        </div>
        {unread > 0 ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onReadAll();
            }}
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] px-2 py-1 text-[10px] font-medium text-slate-200 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
          >
            <CheckCheck className="h-3 w-3" /> Mark all as read
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-600">
            <CheckCheck className="h-3 w-3" /> All read
          </span>
        )}
      </div>
      <div className="scrollbar-thin max-h-[320px] space-y-1.5 overflow-y-scroll p-2">
        {state.notifications.length === 0 ? (
          <p className="px-4 py-8 text-center text-[11px] text-slate-500">
            No notifications. Operational alerts will appear here.
          </p>
        ) : null}
        {state.notifications.map((item) => (
          <div
            key={item.id}
            className={cn(
              "flex items-start gap-2.5 rounded-lg border px-2.5 py-2 transition",
              item.read
                ? "border-transparent hover:bg-white/[0.03]"
                : "border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.06]",
            )}
          >
            <Link
              to={item.link ?? "/"}
              onClick={() => {
                onRead(item.id);
                onNavigate?.();
              }}
              className="flex min-w-0 flex-1 items-start gap-2.5"
            >
              <span
                className={cn(
                  "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                  item.type === "critical"
                    ? "bg-critical-400"
                    : item.type === "warning"
                      ? "bg-caution-400"
                      : item.type === "success"
                        ? "bg-positive-400"
                        : "bg-slate-400",
                  item.read && "opacity-50",
                )}
              />
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-[11px] leading-snug",
                    item.read
                      ? "font-normal text-slate-400"
                      : "font-semibold text-slate-100",
                  )}
                >
                  {item.title}
                </p>
                <p
                  className={cn(
                    "mt-0.5 line-clamp-2 text-[10px] leading-relaxed",
                    item.read ? "text-slate-600" : "text-slate-400",
                  )}
                >
                  {item.description}
                </p>
                <p
                  className="mt-1 text-[9px] text-slate-600"
                  title={formatDateTime(item.createdAt)}
                >
                  {timeAgo(item.createdAt)}
                  {item.read ? " · Read" : ""}
                </p>
              </div>
            </Link>
            {!item.read ? (
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onRead(item.id);
                }}
                className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.1] text-slate-400 transition hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
                aria-label={`Mark "${item.title}" as read`}
                title="Mark as read"
              >
                <Check className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.07] px-3.5 py-2">
        <Link
          to="/audit"
          onClick={onNavigate}
          className="flex items-center justify-between text-[10px] text-slate-500 transition hover:text-slate-300"
        >
          View full audit trail <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
