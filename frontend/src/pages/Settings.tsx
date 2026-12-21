import { useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Database,
  Gauge,
  Info,
  Mail,
  Monitor,
  RefreshCcw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  Workflow,
} from "lucide-react";
import type { AppSettings } from "@/types";
import { useApp } from "@/store/AppStore";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { cn, formatDateTime, toNumber } from "@/lib/utils";

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  ops_manager: "Operations manager",
  analyst: "Analyst",
  viewer: "Viewer",
};

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  icon,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon?: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg px-1 py-2 transition hover:bg-white/[0.02]">
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
          {icon ? <span className="text-slate-500">{icon}</span> : null}
          {label}
        </span>
        <span className="mt-0.5 block text-[9px] leading-relaxed text-slate-500">
          {description}
        </span>
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span
          className={cn(
            "relative h-5 w-9 rounded-full border border-white/[0.08] bg-white/[0.06] transition",
            "peer-checked:border-accent-500/40 peer-checked:bg-accent-500/80",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400/40",
            "after:absolute after:left-[3px] after:top-[3px] after:h-3.5 after:w-3.5",
            "after:rounded-full after:bg-slate-400 after:transition after:content-['']",
            "peer-checked:after:translate-x-4 peer-checked:after:bg-ink-975",
          )}
          aria-hidden
        />
      </span>
    </label>
  );
}

function ReadOnlyStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <p className="text-[9px] uppercase tracking-wider text-slate-600">
        {label}
      </p>
      <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
        {value}
      </p>
      {sub ? <p className="mt-0.5 text-[9px] text-slate-600">{sub}</p> : null}
    </div>
  );
}

export function SettingsPage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const [notifications, setNotifications] = useState<
    AppSettings["notifications"]
  >(state.settings.notifications);
  const [application, setApplication] = useState<
    AppSettings["application"]
  >(state.settings.application);
  const [refreshing, setRefreshing] = useState(false);

  const server = state.serverSettings;
  const profile = state.settings.profile;

  const isDirty = useMemo(
    () =>
      JSON.stringify(notifications) !==
        JSON.stringify(state.settings.notifications) ||
      JSON.stringify(application) !== JSON.stringify(state.settings.application),
    [application, notifications, state.settings],
  );

  const savePreferences = () => {
    actions.updatePreferences({ notifications, application });
    toast({
      title: "Browser preferences saved",
      description:
        "Notification and interface preferences are stored in this browser only.",
      type: "success",
    });
  };

  const discardPreferences = () => {
    setNotifications(state.settings.notifications);
    setApplication(state.settings.application);
  };

  const refreshServerConfig = async () => {
    setRefreshing(true);
    try {
      await actions.refresh();
      toast({
        title: "Server configuration refreshed",
        description:
          "Matching tolerances, risk thresholds and workspace data were reloaded from the API.",
        type: "success",
      });
    } catch (error) {
      toast({
        title: "Refresh failed",
        description:
          error instanceof Error ? error.message : "Could not reload settings.",
        type: "error",
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="System configuration"
        title="Settings"
        description="Review server-controlled matching, risk and workflow configuration. Notification and presentation preferences are stored locally in this browser."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isDirty ? "warning" : "success"}>
              {isDirty ? (
                <>
                  <Info className="h-3 w-3" /> Unsaved browser preferences
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Preferences in sync
                </>
              )}
            </Badge>
            <Badge variant="neutral">
              Server engine {server?.matching_engine_version ?? "not loaded"}
            </Badge>
          </div>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              type="button"
              onClick={() => void refreshServerConfig()}
              loading={refreshing}
            >
              <RefreshCcw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Button
              variant="ghost"
              size="md"
              type="button"
              onClick={discardPreferences}
              disabled={!isDirty}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Discard
            </Button>
            <Button
              variant="primary"
              size="md"
              type="button"
              onClick={savePreferences}
              disabled={!isDirty}
            >
              <Save className="h-3.5 w-3.5" /> Save preferences
            </Button>
          </>
        }
      />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-accent-500/15 bg-accent-500/[0.04] px-4 py-3">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-300/80" />
        <p className="text-[10px] leading-relaxed text-slate-400">
          Matching tolerances, risk thresholds, dual-approval policy, upload
          limits and FX rates are configured by the backend environment and are
          read-only here. Changes require a backend administrator deployment.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <UserRound className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Account profile</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Authenticated API identity used to stamp approvals and audit
                  records
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[9px] uppercase">
              Read-only
            </Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Full name
              </p>
              <p className="mt-1 text-xs text-slate-200">{profile.name || "—"}</p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Email
              </p>
              <p className="mt-1 truncate text-xs text-slate-200">
                {profile.email || "—"}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Role
              </p>
              <p className="mt-1 text-xs text-slate-200">
                {ROLE_LABELS[profile.role] ?? profile.role}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Session
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-positive-400" />
                JWT bearer session
              </p>
            </div>
            <div className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
              <p className="text-[10px] leading-relaxed text-slate-500">
                Profile editing is not exposed by the API. Sign in with an
                administrator-provisioned account for elevated roles such as
                operations manager.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <Bell className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Browser preferences</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Local alert routing and interface options for this browser
                </p>
              </div>
            </div>
            <Badge variant="neutral" className="text-[9px] uppercase">
              Local only
            </Badge>
          </CardHeader>
          <CardContent className="space-y-1">
            <ToggleRow
              label="Exception alerts"
              description="Notify when an exception is created or escalated."
              checked={notifications.exceptionAlerts}
              onChange={(checked) =>
                setNotifications((current) => ({
                  ...current,
                  exceptionAlerts: checked,
                }))
              }
            />
            <ToggleRow
              label="Document processing"
              description="Notify when document extraction completes."
              checked={notifications.documentProcessing}
              onChange={(checked) =>
                setNotifications((current) => ({
                  ...current,
                  documentProcessing: checked,
                }))
              }
            />
            <ToggleRow
              label="Daily digest"
              description="Receive an end-of-day reconciliation summary."
              checked={notifications.dailyDigest}
              onChange={(checked) =>
                setNotifications((current) => ({
                  ...current,
                  dailyDigest: checked,
                }))
              }
            />
            <div className="my-2 h-px bg-white/[0.05]" />
            <ToggleRow
              label="Email delivery"
              description="Route the above alerts to the reviewer mailbox."
              checked={notifications.email}
              onChange={(checked) =>
                setNotifications((current) => ({
                  ...current,
                  email: checked,
                }))
              }
              icon={<Mail className="h-3 w-3" />}
            />
            <ToggleRow
              label="Desktop delivery"
              description="Show in-app notifications for new events."
              checked={notifications.desktop}
              onChange={(checked) =>
                setNotifications((current) => ({
                  ...current,
                  desktop: checked,
                }))
              }
              icon={<Monitor className="h-3 w-3" />}
            />
            <div className="my-2 h-px bg-white/[0.05]" />
            <div className="flex items-center justify-between gap-3 px-1 py-2">
              <div>
                <p className="text-[11px] font-medium text-slate-300">
                  Reduced motion
                </p>
                <p className="mt-0.5 text-[9px] text-slate-500">
                  Disable page and panel transitions in this browser.
                </p>
              </div>
              <div className="flex overflow-hidden rounded-md border border-white/[0.08]">
                {(
                  [
                    { value: true, label: "Animations" },
                    { value: false, label: "Reduced" },
                  ] as const
                ).map((option) => (
                  <button
                    key={String(option.value)}
                    type="button"
                    onClick={() =>
                      setApplication((current) => ({
                        ...current,
                        animations: option.value,
                      }))
                    }
                    className={cn(
                      "px-2.5 py-1.5 text-[10px] font-medium transition",
                      application.animations === option.value
                        ? "bg-accent-500/15 text-accent-200"
                        : "text-slate-500 hover:text-slate-300",
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Matching tolerances</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Variances absorbed before an exception is raised
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[9px] uppercase">
              Server config
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <ReadOnlyStat
                label="Price variance"
                value={`${toNumber(server?.matching_tolerances.price_pct, 0)}%`}
              />
              <ReadOnlyStat
                label="Quantity units"
                value={String(
                  toNumber(server?.matching_tolerances.quantity_units, 0),
                )}
              />
              <ReadOnlyStat
                label="Settlement days"
                value={String(
                  server?.matching_tolerances.settlement_days ?? "—",
                )}
              />
              <ReadOnlyStat
                label="Trade date days"
                value={String(
                  server?.matching_tolerances.trade_date_days ?? "—",
                )}
              />
            </div>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
              <p className="text-[10px] leading-relaxed text-slate-500">
                Matching engine {server?.matching_engine_version ?? "—"} applies
                these tolerances to new match runs. Existing exceptions remain
                in the queue until resolved by a reviewer.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-critical-500/20 bg-critical-500/[0.06] text-critical-400">
                <Gauge className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Risk and workflow policy</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Severity bands, approvals and upload limits
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[9px] uppercase">
              Server config
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <ReadOnlyStat
                label="High-risk at score"
                value={String(server?.risk_thresholds.high ?? "—")}
              />
              <ReadOnlyStat
                label="Critical at score"
                value={String(server?.risk_thresholds.critical ?? "—")}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Workflow className="h-3.5 w-3.5 text-accent-300/80" />
                <div>
                  <p className="text-[11px] font-medium text-slate-300">
                    Dual approval required
                  </p>
                  <p className="mt-0.5 text-[9px] text-slate-500">
                    Requires an approver with a distinct role before enforcement
                    actions.
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  server?.require_dual_approval ? "accent" : "neutral"
                }
              >
                {server?.require_dual_approval ? "Enabled" : "Disabled"}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Database className="h-3.5 w-3.5 text-accent-300/80" />
                <div>
                  <p className="text-[11px] font-medium text-slate-300">
                    Maximum upload size
                  </p>
                  <p className="mt-0.5 text-[9px] text-slate-500">
                    Enforced by the document upload endpoint.
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs text-slate-200">
                {server?.max_upload_size_mb ?? "—"} MB
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <ShieldCheck className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>FX rates to USD</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Used for exposure and notional conversion
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[9px] uppercase">
              Server config
            </Badge>
          </CardHeader>
          <CardContent>
            {server ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(server.fx_rates).map(([currency, rate]) => (
                  <div
                    key={currency}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                  >
                    <span className="font-mono text-[11px] text-slate-300">
                      {currency}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {rate}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                FX rates are not available.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <Users className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Workspace users</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Accounts available for reviewer assignment and approval
                </p>
              </div>
            </div>
            <span className="text-[10px] text-slate-500">
              {state.users.length} account{state.users.length === 1 ? "" : "s"}
            </span>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {state.users.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                No users were returned by the API.
              </p>
            ) : (
              state.users.map((user) => (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-slate-200">
                      {user.full_name}
                      {user.id === state.currentUser?.id ? (
                        <span className="ml-1.5 text-[9px] font-normal text-accent-300">
                          you
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-[9px] text-slate-500">
                      {user.email} · registered {formatDateTime(user.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="neutral" className="text-[9px] uppercase">
                      {ROLE_LABELS[user.role] ?? user.role}
                    </Badge>
                    <Badge
                      variant={user.is_active ? "success" : "neutral"}
                      className="text-[9px] uppercase"
                    >
                      {user.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-ink-900/60 px-4 py-3">
        <div className="flex items-center gap-2 text-[10px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-positive-400/70" />
          Server configuration is loaded from the authenticated API. Browser
          preferences never leave this device.
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={discardPreferences}
            disabled={!isDirty}
          >
            Discard changes
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={savePreferences}
            disabled={!isDirty}
          >
            <Save className="h-3.5 w-3.5" /> Save preferences
          </Button>
        </div>
      </div>
    </div>
  );
}
