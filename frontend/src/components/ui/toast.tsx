import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastType = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  type: ToastType;
}

interface ToastOptions {
  title: string;
  description?: string;
  type?: ToastType;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const icons: Record<ToastType, ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-positive-400" />,
  error: <XCircle className="h-4 w-4 text-critical-400" />,
  warning: <AlertTriangle className="h-4 w-4 text-caution-400" />,
  info: <Info className="h-4 w-4 text-accent-300" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, type = "info" }: ToastOptions) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((items) => [
        ...items.slice(-3),
        { id, title, description, type },
      ]);
      window.setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 20, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-xl border bg-ink-850/95 px-4 py-3 shadow-popover backdrop-blur",
                item.type === "success"
                  ? "border-positive-500/25"
                  : item.type === "error"
                    ? "border-critical-500/30"
                    : item.type === "warning"
                      ? "border-caution-500/25"
                      : "border-white/[0.08]",
              )}
              role="status"
            >
              <span className="mt-0.5">{icons[item.type]}</span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-100">
                  {item.title}
                </p>
                {item.description ? (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                    {item.description}
                  </p>
                ) : null}
              </div>
              <button
                onClick={() => dismiss(item.id)}
                className="rounded p-1 text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}
