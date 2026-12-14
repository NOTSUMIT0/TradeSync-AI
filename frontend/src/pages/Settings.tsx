import { useEffect, useMemo, useState } from "react";
import { useForm, type UseFormRegisterReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  Download,
  Gauge,
  Info,
  Mail,
  Monitor,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Workflow,
} from "lucide-react";
import type { AppSettings } from "@/types";
import { useApp } from "@/store/AppStore";
import { DEFAULT_SETTINGS } from "@/data/demoData";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { cn, formatDateTime } from "@/lib/utils";

const settingsSchema = z.object({
  profile: z.object({
    name: z.string().trim().min(2, "Enter the reviewer's full name."),
    email: z
      .string()
      .trim()
      .min(1, "Enter an email address.")
      .email("Enter a valid email address."),
    role: z.string().trim().min(2, "Enter a role."),
    team: z.string().trim().min(2, "Enter a team name."),
  }),
  notifications: z.object({
    exceptionAlerts: z.boolean(),
    documentProcessing: z.boolean(),
    dailyDigest: z.boolean(),
    email: z.boolean(),
    desktop: z.boolean(),
  }),
  riskThresholds: z
    .object({
      high: z
        .number({ invalid_type_error: "Enter a high-risk score." })
        .min(1, "Minimum is 1.")
        .max(98, "Maximum is 98."),
      critical: z
        .number({ invalid_type_error: "Enter a critical-risk score." })
        .min(2, "Minimum is 2.")
        .max(99, "Maximum is 99."),
    })
    .refine((value) => value.critical > value.high, {
      message: "Critical must be higher than high.",
      path: ["critical"],
    }),
  tolerances: z.object({
    pricePct: z
      .number({ invalid_type_error: "Enter a price tolerance." })
      .min(0, "Tolerance cannot be negative.")
      .max(5, "Maximum variance is 5%."),
    quantityUnits: z
      .number({ invalid_type_error: "Enter a quantity tolerance." })
      .min(0, "Tolerance cannot be negative.")
      .max(100000, "Maximum is 100,000 units."),
    settlementDays: z
      .number({ invalid_type_error: "Enter a settlement tolerance." })
      .min(0, "Tolerance cannot be negative.")
      .max(10, "Maximum is 10 days."),
  }),
  workflow: z.object({
    autoAssign: z.boolean(),
    requireDualApproval: z.boolean(),
    autoEscalateHours: z
      .number({ invalid_type_error: "Enter an escalation window." })
      .min(1, "Minimum is 1 hour.")
      .max(72, "Maximum is 72 hours."),
  }),
  application: z.object({
    density: z.enum(["comfortable", "compact"]),
    animations: z.boolean(),
  }),
});

const SECTION_ICONS = {
  profile: UserRound,
  notifications: Bell,
  risk: ShieldCheck,
  tolerances: SlidersHorizontal,
  workflow: Workflow,
  application: Monitor,
};

export function SettingsPage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const [resetOpen, setResetOpen] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<AppSettings>({
    resolver: zodResolver(settingsSchema),
    defaultValues: state.settings,
    mode: "onBlur",
  });

  useEffect(() => {
    reset(state.settings);
  }, [reset, state.settings]);

  const documentCount = useMemo(
    () => state.brokerConfirmations.length + state.uploadedDocuments.length,
    [state.brokerConfirmations.length, state.uploadedDocuments.length],
  );

  const onSubmit = (values: AppSettings) => {
    actions.updateSettings(values, state.settings.profile.name);
    reset(values);
    toast({
      title: "Configuration saved",
      description:
        "Your settings were applied and the change was written to the audit trail.",
      type: "success",
    });
  };

  const exportSnapshot = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      product: "TradeSync AI",
      environment: "Proof of concept",
      state,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tradesync-ai-demo-snapshot.json";
    anchor.click();
    URL.revokeObjectURL(url);
    toast({
      title: "Demo snapshot exported",
      description: "The active local dataset and configuration were exported.",
      type: "success",
    });
  };

  const confirmReset = () => {
    actions.resetDemo();
    reset(DEFAULT_SETTINGS);
    setResetOpen(false);
    toast({
      title: "Demo workspace reset",
      description:
        "Trades, confirmations, exceptions, documents and settings were restored to the seeded dataset.",
      type: "warning",
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow="System configuration"
        title="Settings"
        description="Configure reviewer identity, notification routing, matching tolerances, risk thresholds and workflow controls. Changes are validated and recorded in the audit trail."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isDirty ? "warning" : "success"}>
              {isDirty ? (
                <>
                  <AlertTriangle className="h-3 w-3" /> Unsaved changes
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Configuration in sync
                </>
              )}
            </Badge>
            <span className="text-[10px] text-slate-500">
              Saved configuration is persisted locally for this demo session.
            </span>
          </div>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              type="button"
              onClick={() => reset(state.settings)}
              disabled={!isDirty}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Discard
            </Button>
            <Button
              variant="primary"
              size="md"
              type="submit"
              form="settings-form"
              loading={isSubmitting}
            >
              <Save className="h-3.5 w-3.5" /> Save configuration
            </Button>
          </>
        }
      />

      <form
        id="settings-form"
        onSubmit={handleSubmit(onSubmit)}
        className="grid grid-cols-1 gap-4 xl:grid-cols-2"
        noValidate
      >
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <SECTION_ICONS.profile className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Reviewer profile</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Identity stamped on approvals and audit records
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="profile-name">Full name</Label>
              <Input
                id="profile-name"
                autoComplete="name"
                {...register("profile.name")}
              />
              <FieldError message={errors.profile?.name?.message} />
            </div>
            <div>
              <Label htmlFor="profile-role">Role</Label>
              <Input id="profile-role" {...register("profile.role")} />
              <FieldError message={errors.profile?.role?.message} />
            </div>
            <div>
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                type="email"
                autoComplete="email"
                {...register("profile.email")}
              />
              <FieldError message={errors.profile?.email?.message} />
            </div>
            <div>
              <Label htmlFor="profile-team">Team</Label>
              <Input id="profile-team" {...register("profile.team")} />
              <FieldError message={errors.profile?.team?.message} />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
                <p className="text-[10px] leading-relaxed text-slate-500">
                  The reviewer profile is used to attribute human approvals.
                  Automated extraction and matching events remain system-owned
                  and cannot be re-attributed.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <SECTION_ICONS.notifications className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Notifications</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Operational alert routing for this demo session
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <ToggleRow
              label="Exception alerts"
              description="Notify when an exception is created or escalated."
              registration={register("notifications.exceptionAlerts")}
            />
            <ToggleRow
              label="Document processing"
              description="Notify when document extraction completes."
              registration={register("notifications.documentProcessing")}
            />
            <ToggleRow
              label="Daily digest"
              description="Receive an end-of-day reconciliation summary."
              registration={register("notifications.dailyDigest")}
            />
            <div className="my-2 h-px bg-white/[0.05]" />
            <ToggleRow
              label="Email delivery"
              description="Route the above alerts to the reviewer mailbox."
              registration={register("notifications.email")}
              icon={<Mail className="h-3 w-3" />}
            />
            <ToggleRow
              label="Desktop delivery"
              description="Show in-app toast notifications for new events."
              registration={register("notifications.desktop")}
              icon={<Monitor className="h-3 w-3" />}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-critical-500/20 bg-critical-500/[0.06] text-critical-400">
                <SECTION_ICONS.risk className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Risk thresholds</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Scores that separate high from critical escalation
                </p>
              </div>
            </div>
            <Gauge className="h-4 w-4 text-slate-600" />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="risk-high">High-risk at score</Label>
                <Input
                  id="risk-high"
                  type="number"
                  min={1}
                  max={98}
                  step={1}
                  {...register("riskThresholds.high", { valueAsNumber: true })}
                />
                <FieldError message={errors.riskThresholds?.high?.message} />
              </div>
              <div>
                <Label htmlFor="risk-critical">Critical at score</Label>
                <Input
                  id="risk-critical"
                  type="number"
                  min={2}
                  max={99}
                  step={1}
                  {...register("riskThresholds.critical", {
                    valueAsNumber: true,
                  })}
                />
                <FieldError message={errors.riskThresholds?.critical?.message} />
              </div>
            </div>
            <div className="relative">
              <div className="flex h-2 overflow-hidden rounded-full">
                <div className="h-full flex-1 bg-positive-500/50" />
                <div className="h-full flex-1 bg-caution-500/50" />
                <div className="h-full flex-1 bg-critical-500/40" />
                <div className="h-full flex-1 bg-critical-500/70" />
              </div>
              <p className="mt-2 text-[9px] leading-relaxed text-slate-600">
                Low → medium → high → critical. Risk scores remain derived; only
                the band boundaries are configurable.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <SECTION_ICONS.tolerances className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Matching tolerances</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Variances absorbed before an exception is raised
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[9px]">
              Applied on re-match
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="tolerance-price">Price variance %</Label>
                <Input
                  id="tolerance-price"
                  type="number"
                  min={0}
                  max={5}
                  step={0.01}
                  {...register("tolerances.pricePct", { valueAsNumber: true })}
                />
                <FieldError message={errors.tolerances?.pricePct?.message} />
              </div>
              <div>
                <Label htmlFor="tolerance-quantity">Quantity units</Label>
                <Input
                  id="tolerance-quantity"
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  {...register("tolerances.quantityUnits", {
                    valueAsNumber: true,
                  })}
                />
                <FieldError
                  message={errors.tolerances?.quantityUnits?.message}
                />
              </div>
              <div>
                <Label htmlFor="tolerance-settlement">Settlement days</Label>
                <Input
                  id="tolerance-settlement"
                  type="number"
                  min={0}
                  max={10}
                  step={1}
                  {...register("tolerances.settlementDays", {
                    valueAsNumber: true,
                  })}
                />
                <FieldError
                  message={errors.tolerances?.settlementDays?.message}
                />
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
              <p className="text-[10px] leading-relaxed text-slate-500">
                Tolerances affect comparison results immediately after saving.
                Existing exceptions are not resolved automatically; they remain
                in the queue until a reviewer closes them.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <SECTION_ICONS.workflow className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Workflow controls</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Assignment, approval and escalation policy
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <ToggleRow
              label="Automatic assignment"
              description="Assign new exceptions to the on-duty reviewer."
              registration={register("workflow.autoAssign")}
            />
            <ToggleRow
              label="Require dual approval"
              description="Enforce a second-reviewer confirmation for corrective actions."
              registration={register("workflow.requireDualApproval")}
            />
            <div>
              <Label htmlFor="workflow-escalation">
                Auto-escalate unresolved after (hours)
              </Label>
              <Select
                id="workflow-escalation"
                {...register("workflow.autoEscalateHours", {
                  valueAsNumber: true,
                })}
              >
                {[2, 4, 6, 12, 24, 48, 72].map((hours) => (
                  <option key={hours} value={hours}>
                    {hours} hours
                  </option>
                ))}
              </Select>
              <FieldError
                message={errors.workflow?.autoEscalateHours?.message}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <SECTION_ICONS.application className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Application</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Presentation preferences for the demo workspace
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="application-density">Table density</Label>
                <Select
                  id="application-density"
                  {...register("application.density")}
                >
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </Select>
              </div>
              <div className="flex items-end">
                <Badge variant="neutral" className="mb-1 h-9 px-3">
                  <Monitor className="h-3 w-3" /> Desktop & mobile ready
                </Badge>
              </div>
            </div>
            <ToggleRow
              label="Interface animations"
              description="Enable page and panel transitions."
              registration={register("application.animations")}
            />
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-slate-300">
                <Database className="h-3.5 w-3.5" />
              </span>
              <div>
                <CardTitle>Demo data management</CardTitle>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Local persistence, export and restore controls
                </p>
              </div>
            </div>
            <Badge variant="accent">Synthetic data only</Badge>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { label: "Internal trades", value: state.internalTrades.length },
                {
                  label: "Broker confirmations",
                  value: state.brokerConfirmations.length,
                },
                { label: "Documents", value: documentCount },
                { label: "Audit events", value: state.auditLogs.length },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                >
                  <p className="text-[9px] uppercase tracking-wider text-slate-600">
                    {item.label}
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.015] px-3 py-3">
              <div>
                <p className="text-[11px] font-medium text-slate-300">
                  State persisted in this browser
                </p>
                <p className="mt-0.5 text-[9px] text-slate-600">
                  Key: tradesync-ai:demo-state:v2 · last audit event{" "}
                  {state.auditLogs[0]
                    ? formatDateTime(state.auditLogs[0].timestamp)
                    : "not available"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={exportSnapshot}
                >
                  <Download className="h-3.5 w-3.5" /> Export JSON
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="text-critical-400 hover:text-critical-300"
                  onClick={() => setResetOpen(true)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset demo
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-ink-900/60 px-4 py-3 xl:col-span-2">
          <div className="flex items-center gap-2 text-[10px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-positive-400/70" />
            Configuration changes require reviewer authorization and are
            appended to the audit log.
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => reset(state.settings)}
              disabled={!isDirty}
            >
              Discard changes
            </Button>
            <Button type="submit" variant="primary" size="md">
              <Save className="h-3.5 w-3.5" /> Save configuration
            </Button>
          </div>
        </div>
      </form>

      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset demo workspace?"
        description="This restores the seeded proof-of-concept dataset."
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setResetOpen(false)}
            >
              Cancel
            </Button>
            <Button variant="danger" size="md" onClick={confirmReset}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset everything
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-lg border border-critical-500/20 bg-critical-500/[0.04] p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-critical-400" />
            <p className="text-[11px] leading-relaxed text-slate-400">
              Any uploaded documents, manual matches, assignments, approvals,
              resolutions and configuration changes made in this session will be
              discarded. The seeded demo trades and confirmations will be
              restored.
            </p>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">
            This action cannot be undone. The reset itself is a local demo
            operation and does not affect any external system.
          </p>
        </div>
      </Dialog>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  registration,
  icon,
}: {
  label: string;
  description: string;
  registration: UseFormRegisterReturn;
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
          {...registration}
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
