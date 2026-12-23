import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Mode = "login" | "register";

export function AuthPage() {
  const { state, actions } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"analyst" | "viewer">("analyst");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }
    if (mode === "register" && fullName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      if (mode === "register") {
        const created = await actions.register({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          role,
        });
        setNotice(
          `Registration received for ${created.email}. An administrator must approve your account before you can sign in.`,
        );
        setMode("login");
        setPassword("");
        setError(null);
      } else {
        await actions.login(email.trim(), password);
        navigate("/", { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Authentication failed.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink-975 px-4 py-10 text-slate-200">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_55%_at_50%_-10%,rgba(8,145,178,0.22),transparent_70%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_45%_40%_at_100%_100%,rgba(251,113,133,0.08),transparent_65%)]" />
        <div className="absolute inset-0 opacity-[0.3] [background-image:linear-gradient(rgba(148,163,184,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.04)_1px,transparent_1px)] [background-size:56px_56px]" />
      </div>

      <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-900/80 shadow-popover backdrop-blur-xl lg:grid-cols-2">
        <div className="hidden flex-col justify-between border-r border-white/[0.06] bg-gradient-to-br from-accent-500/[0.08] via-transparent to-transparent p-8 lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 shadow-[0_4px_20px_-4px_rgba(8,145,178,0.8)]">
                <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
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
              <div>
                <p className="text-lg font-semibold tracking-tight text-white">
                  TradeSync <span className="text-accent-400">AI</span>
                </p>
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-500">
                  Post-trade intelligence
                </p>
              </div>
            </div>

            <h1 className="mt-10 text-2xl font-semibold leading-tight tracking-tight text-white">
              Reconciliation, exceptions and confirmations in one operations
              workspace.
            </h1>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Sign in to connect to the TradeSync FastAPI backend. Documents are
              extracted, matched and audited server-side with role-based
              authorization.
            </p>

            <div className="mt-8 space-y-3">
              {[
                {
                  icon: Sparkles,
                  title: "Deterministic matching engine",
                  detail:
                    "Authoritative field comparison, tolerance checks and risk scoring from the backend.",
                },
                {
                  icon: ShieldCheck,
                  title: "Role-controlled workflow",
                  detail:
                    "Reviewer assignment, four-eyes approval and append-only audit events.",
                },
                {
                  icon: LockKeyhole,
                  title: "JWT bearer session",
                  detail:
                    "Access token is stored in this browser and attached to every protected API request.",
                },
              ].map((item) => (
                <div key={item.title} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                    <item.icon className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-medium text-slate-200">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[10px] text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-positive-400" />
            Connected to API · workspace data loaded from backend
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent-400/80">
                {mode === "login" ? "Welcome back" : "Create account"}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-white">
                {mode === "login" ? "Sign in to workspace" : "Register access"}
              </h2>
            </div>
            <Badge variant="accent" className="text-[9px] uppercase">
              API session
            </Badge>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-white/[0.06] bg-white/[0.02] p-1">
            {(["login", "register"] as Mode[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setMode(item);
                  setError(null);
                  setNotice(null);
                }}
                className={cn(
                  "h-8 rounded-md text-xs font-medium transition",
                  mode === item
                    ? "bg-accent-500/15 text-accent-200 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.2)]"
                    : "text-slate-500 hover:text-slate-300",
                )}
              >
                {item === "login" ? "Sign in" : "Register"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === "register" ? (
              <>
                <div>
                  <Label htmlFor="auth-name">Full name</Label>
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <Input
                      id="auth-name"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Alex Morgan"
                      autoComplete="name"
                      className="pl-9"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="auth-role">Role</Label>
                  <Select
                    id="auth-role"
                    value={role}
                    onChange={(event) =>
                      setRole(event.target.value as "analyst" | "viewer")
                    }
                  >
                    <option value="analyst">
                      Analyst · review, assign and resolve exceptions
                    </option>
                    <option value="viewer">
                      Viewer · read-only access
                    </option>
                  </Select>
                  <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
                    Self-registration is limited to analyst and viewer accounts.
                    New accounts remain pending until an administrator approves
                    them; admin and ops-manager accounts are provisioned by the
                    backend administrator.
                  </p>
                </div>
              </>
            ) : null}

            <div>
              <Label htmlFor="auth-email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <Input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="reviewer@example.com"
                  autoComplete="email"
                  className="pl-9"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="auth-password">Password</Label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <Input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={
                    mode === "register"
                      ? "At least 8 characters"
                      : "Enter your password"
                  }
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  className="pl-9"
                />
              </div>
            </div>

            {notice ? (
              <div
                role="status"
                className="rounded-lg border border-positive-500/25 bg-positive-500/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-positive-300"
              >
                {notice}
              </div>
            ) : null}

            {error || state.error ? (
              <div
                role="alert"
                className="rounded-lg border border-critical-500/25 bg-critical-500/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-critical-300"
              >
                {error ?? state.error}
              </div>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              loading={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {mode === "login" ? "Signing in…" : "Creating account…"}
                </>
              ) : (
                <>
                  {mode === "login" ? "Sign in" : "Request registration"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </form>

          <p className="mt-5 text-center text-[10px] leading-relaxed text-slate-600">
            Sessions expire according to backend JWT settings. Signing out
            removes the token from this browser.
          </p>
        </div>
      </div>
    </div>
  );
}
