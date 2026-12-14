import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  AppSettings,
  AppState,
  AuditEvent,
  AuditEventType,
  BrokerConfirmation,
  ExceptionRecord,
  InternalTrade,
  NotificationType,
  UploadedDocument,
} from "@/types";
import { createInitialState, DEFAULT_SETTINGS } from "@/data/demoData";
import {
  compareTrade,
  computeRiskScore,
  deriveCategory,
} from "@/lib/matching";
import { uid } from "@/lib/utils";

const STORAGE_KEY = "tradesync-ai:demo-state:v2";

function loadState(): AppState {
  if (typeof window === "undefined") return createInitialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || parsed.version !== 2) return createInitialState();
    return {
      ...createInitialState(),
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
        profile: { ...DEFAULT_SETTINGS.profile, ...parsed.settings?.profile },
        notifications: {
          ...DEFAULT_SETTINGS.notifications,
          ...parsed.settings?.notifications,
        },
        riskThresholds: {
          ...DEFAULT_SETTINGS.riskThresholds,
          ...parsed.settings?.riskThresholds,
        },
        tolerances: {
          ...DEFAULT_SETTINGS.tolerances,
          ...parsed.settings?.tolerances,
        },
        workflow: {
          ...DEFAULT_SETTINGS.workflow,
          ...parsed.settings?.workflow,
        },
        application: {
          ...DEFAULT_SETTINGS.application,
          ...parsed.settings?.application,
        },
      },
    };
  } catch {
    return createInitialState();
  }
}

function nextId(prefix: string, existing: string[]): string {
  const numbers = existing
    .map((id) => Number(id.replace(/\D/g, "")))
    .filter((value) => Number.isFinite(value));
  const next = numbers.length === 0 ? 1001 : Math.max(...numbers) + 1;
  return `${prefix}-${next}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function appendAudit(
  state: AppState,
  actor: string,
  actorType: AuditEvent["actorType"],
  eventType: AuditEventType,
  description: string,
  extra: Partial<AuditEvent> = {},
): AuditEvent[] {
  const event: AuditEvent = {
    id: nextId("AUD", state.auditLogs.map((item) => item.id)),
    timestamp: nowIso(),
    actor,
    actorType,
    eventType,
    description,
    ...extra,
  };
  return [event, ...state.auditLogs];
}

function appendNotification(
  state: AppState,
  title: string,
  description: string,
  type: NotificationType,
  link?: string,
): AppState["notifications"] {
  return [
    {
      id: nextId("NTF", state.notifications.map((item) => item.id)),
      title,
      description,
      type,
      createdAt: nowIso(),
      read: false,
      link,
    },
    ...state.notifications,
  ];
}

function statusLabel(status: ExceptionRecord["status"]): string {
  switch (status) {
    case "open":
      return "Open";
    case "in_review":
      return "In review";
    case "escalated":
      return "Escalated";
    case "resolved":
      return "Resolved";
  }
}

interface AddDocumentInput {
  fileName: string;
  format: UploadedDocument["format"];
  sizeKb: number;
  category: string;
  confidence: number;
  extractedFields: UploadedDocument["extractedFields"];
  pipeline: UploadedDocument["pipeline"];
}

export interface ResolveOptions {
  applyCorrection: boolean;
  note: string;
  actor: string;
}

export interface ManualLinkResult {
  status: "matched" | "exception" | "review";
  confidence: number;
}

interface AppActions {
  addDocument: (input: AddDocumentInput) => string;
  assignException: (
    exceptionId: string,
    reviewer: string,
    actor: string,
  ) => void;
  requestBrokerVerification: (
    exceptionId: string,
    note: string,
    actor: string,
  ) => void;
  escalateException: (
    exceptionId: string,
    note: string,
    actor: string,
  ) => void;
  resolveException: (exceptionId: string, options: ResolveOptions) => void;
  approveConfirmation: (tradeId: string, actor: string) => void;
  generateConfirmation: (tradeId: string) => void;
  manualLink: (
    confirmationId: string,
    internalTradeId: string,
    actor: string,
  ) => ManualLinkResult | null;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  updateSettings: (settings: AppSettings, actor: string) => void;
  resetDemo: () => void;
}

interface AppContextValue {
  state: AppState;
  actions: AppActions;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Demo persistence can fail in private mode; the session still works.
    }
  }, [state]);

  const addDocument = useCallback((input: AddDocumentInput): string => {
    const id = uid("doc");
    setState((previous) => {
      const document: UploadedDocument = {
        ...input,
        id,
        uploadedAt: nowIso(),
        uploadedBy: previous.settings.profile.name,
        status: "processed",
      };
      const withAudit = appendAudit(
        previous,
        "Document Intake Service",
        "system",
        "Document uploaded",
        `${input.fileName} uploaded by ${previous.settings.profile.name}.`,
        { previousStatus: "—", newStatus: "Received" },
      );
      const withExtraction = {
        ...previous,
        auditLogs: appendAudit(
          { ...previous, auditLogs: withAudit },
          "Extraction Engine",
          "ai",
          "Extraction completed",
          `${input.extractedFields.length} trade fields extracted from ${input.fileName} at ${input.confidence}% confidence.`,
          { previousStatus: "Received", newStatus: "Extracted" },
        ),
      };
      return {
        ...previous,
        uploadedDocuments: [document, ...previous.uploadedDocuments],
        auditLogs: withExtraction.auditLogs,
        notifications: appendNotification(
          previous,
          "Document processed",
          `${input.fileName} was classified and extracted successfully.`,
          "success",
          "/documents",
        ),
      };
    });
    return id;
  }, []);

  const assignException = useCallback(
    (exceptionId: string, reviewer: string, actor: string) => {
      setState((previous) => {
        const exception = previous.exceptions.find(
          (item) => item.id === exceptionId,
        );
        if (!exception) return previous;
        const nextStatus =
          exception.status === "escalated" ? "escalated" : "in_review";
        const trade = previous.internalTrades.find(
          (item) => item.id === exception.tradeId,
        );
        return {
          ...previous,
          exceptions: previous.exceptions.map((item) =>
            item.id === exceptionId
              ? {
                  ...item,
                  assignedReviewer: reviewer,
                  status: nextStatus,
                  updatedAt: nowIso(),
                }
              : item,
          ),
          auditLogs: appendAudit(
            previous,
            actor,
            "human",
            "Reviewer assigned",
            `${reviewer} assigned to ${exceptionId} (${exception.category}).`,
            {
              tradeId: trade?.tradeId,
              previousStatus: statusLabel(exception.status),
              newStatus: statusLabel(nextStatus),
            },
          ),
          notifications: appendNotification(
            previous,
            "Exception assigned",
            `${exceptionId} assigned to ${reviewer}.`,
            "info",
            `/exceptions/${exceptionId}`,
          ),
        };
      });
    },
    [],
  );

  const requestBrokerVerification = useCallback(
    (exceptionId: string, note: string, actor: string) => {
      setState((previous) => {
        const exception = previous.exceptions.find(
          (item) => item.id === exceptionId,
        );
        if (!exception) return previous;
        const trade = previous.internalTrades.find(
          (item) => item.id === exception.tradeId,
        );
        const nextStatus =
          exception.status === "escalated" ? "escalated" : "in_review";
        return {
          ...previous,
          exceptions: previous.exceptions.map((item) =>
            item.id === exceptionId
              ? { ...item, status: nextStatus, updatedAt: nowIso() }
              : item,
          ),
          auditLogs: appendAudit(
            previous,
            actor,
            "human",
            "Broker verification requested",
            `Verification requested from ${exception.confirmationId} counterparty. Note: ${note}`,
            {
              tradeId: trade?.tradeId,
              previousStatus: statusLabel(exception.status),
              newStatus: statusLabel(nextStatus),
            },
          ),
          notifications: appendNotification(
            previous,
            "Broker verification requested",
            `Verification request logged for ${exceptionId}.`,
            "warning",
            `/exceptions/${exceptionId}`,
          ),
        };
      });
    },
    [],
  );

  const escalateException = useCallback(
    (exceptionId: string, note: string, actor: string) => {
      setState((previous) => {
        const exception = previous.exceptions.find(
          (item) => item.id === exceptionId,
        );
        if (!exception) return previous;
        const trade = previous.internalTrades.find(
          (item) => item.id === exception.tradeId,
        );
        return {
          ...previous,
          exceptions: previous.exceptions.map((item) =>
            item.id === exceptionId
              ? {
                  ...item,
                  status: "escalated",
                  riskScore: Math.min(99, item.riskScore + 4),
                  updatedAt: nowIso(),
                }
              : item,
          ),
          auditLogs: appendAudit(
            previous,
            actor,
            "human",
            "Exception escalated",
            `Escalation raised for ${exceptionId}. Reason: ${note}`,
            {
              tradeId: trade?.tradeId,
              previousStatus: statusLabel(exception.status),
              newStatus: "Escalated",
            },
          ),
          notifications: appendNotification(
            previous,
            "Exception escalated",
            `${exceptionId} escalated to the operations control desk.`,
            "critical",
            `/exceptions/${exceptionId}`,
          ),
        };
      });
    },
    [],
  );

  const resolveException = useCallback(
    (exceptionId: string, options: ResolveOptions) => {
      setState((previous) => {
        const exception = previous.exceptions.find(
          (item) => item.id === exceptionId,
        );
        if (!exception) return previous;
        const trade = previous.internalTrades.find(
          (item) => item.id === exception.tradeId,
        );
        const confirmation = previous.brokerConfirmations.find(
          (item) => item.id === exception.confirmationId,
        );
        if (!trade || !confirmation) return previous;

        let updatedTrade: InternalTrade = trade;
        let correctedFields: string[] = [];

        if (options.applyCorrection) {
          const result = compareTrade(
            trade,
            confirmation,
            previous.settings.tolerances,
          );
          correctedFields = result.discrepancies
            .filter((field) => field.status === "mismatch")
            .map((field) => field.field);
          updatedTrade = applyBrokerCorrection(trade, confirmation, correctedFields);
        }

        const internalTrades = previous.internalTrades.map((item) =>
          item.id === trade.id ? updatedTrade : item,
        );

        return {
          ...previous,
          internalTrades,
          exceptions: previous.exceptions.map((item) =>
            item.id === exceptionId
              ? {
                  ...item,
                  status: "resolved",
                  resolution: options.note,
                  resolvedAt: nowIso(),
                  updatedAt: nowIso(),
                }
              : item,
          ),
          auditLogs: appendAudit(
            previous,
            options.actor,
            "human",
            "Exception resolved",
            options.applyCorrection
              ? `Exception ${exceptionId} resolved. ${correctedFields.length} field(s) corrected from the verified broker confirmation (${correctedFields.join(", ")}). Note: ${options.note}`
              : `Exception ${exceptionId} marked resolved without record correction. Note: ${options.note}`,
            {
              tradeId: trade.tradeId,
              previousStatus: "Exception",
              newStatus: "Resolved",
            },
          ),
          notifications: appendNotification(
            previous,
            "Exception resolved",
            `${exceptionId} was resolved by ${options.actor}.`,
            "success",
            `/exceptions/${exceptionId}`,
          ),
        };
      });
    },
    [],
  );

  const approveConfirmation = useCallback((tradeId: string, actor: string) => {
    setState((previous) => {
      const existing = previous.confirmationStates[tradeId];
      if (existing && existing.status !== "pending_approval") return previous;
      const trade = previous.internalTrades.find((item) => item.id === tradeId);
      const base =
        existing ??
        ({
          tradeId,
          status: "pending_approval",
          history: [
            {
              status: "pending_approval",
              at: nowIso(),
              by: "system",
              note: "Matched trade queued for confirmation approval.",
            },
          ],
        } satisfies AppState["confirmationStates"][string]);
      return {
        ...previous,
        confirmationStates: {
          ...previous.confirmationStates,
          [tradeId]: {
            ...base,
            status: "approved",
            approvedBy: actor,
            approvedAt: nowIso(),
            history: [
              ...base.history,
              {
                status: "approved",
                at: nowIso(),
                by: actor,
                note: "Matched terms verified against the broker confirmation.",
              },
            ],
          },
        },
        auditLogs: appendAudit(
          previous,
          actor,
          "human",
          "Approval granted",
          `Confirmation approved for ${trade?.tradeId ?? tradeId}.`,
          {
            tradeId: trade?.tradeId,
            previousStatus: "Pending approval",
            newStatus: "Approved",
          },
        ),
        notifications: appendNotification(
          previous,
          "Confirmation approved",
          `${trade?.tradeId ?? tradeId} is ready for confirmation generation.`,
          "success",
          "/confirmations",
        ),
      };
    });
  }, []);

  const generateConfirmation = useCallback((tradeId: string) => {
    setState((previous) => {
      const existing = previous.confirmationStates[tradeId];
      if (!existing || existing.status !== "approved") return previous;
      const trade = previous.internalTrades.find((item) => item.id === tradeId);
      return {
        ...previous,
        confirmationStates: {
          ...previous.confirmationStates,
          [tradeId]: {
            ...existing,
            status: "generated",
            generatedAt: nowIso(),
            history: [
              ...existing.history,
              {
                status: "generated",
                at: nowIso(),
                by: "system",
                note: "Confirmation advice generated and queued for counterparty dispatch.",
              },
            ],
          },
        },
        auditLogs: appendAudit(
          previous,
          "Confirmation Service",
          "system",
          "Confirmation generated",
          `Confirmation advice generated for ${trade?.counterparty ?? "counterparty"}.`,
          {
            tradeId: trade?.tradeId,
            previousStatus: "Approved",
            newStatus: "Generated",
          },
        ),
        notifications: appendNotification(
          previous,
          "Confirmation generated",
          `${trade?.tradeId ?? tradeId} confirmation advice is ready.`,
          "success",
          "/confirmations",
        ),
      };
    });
  }, []);

  const manualLink = useCallback(
    (
      confirmationId: string,
      internalTradeId: string,
      actor: string,
    ): ManualLinkResult | null => {
      const confirmation = state.brokerConfirmations.find(
        (item) => item.id === confirmationId,
      );
      const internal = state.internalTrades.find(
        (item) => item.id === internalTradeId,
      );
      if (!confirmation || !internal) return null;
      if (confirmation.internalTradeId) return null;
      if (
        state.brokerConfirmations.some(
          (item) => item.internalTradeId === internalTradeId,
        )
      ) {
        return null;
      }

      const linked: BrokerConfirmation = {
        ...confirmation,
        internalTradeId: internal.id,
        tradeId: internal.tradeId,
      };
      const match = compareTrade(
        internal,
        linked,
        state.settings.tolerances,
      );
      const newException: ExceptionRecord | null =
        match.status === "exception"
          ? {
              id: nextId(
                "EXC",
                state.exceptions.map((item) => item.id),
              ),
              tradeId: internal.id,
              confirmationId: confirmation.id,
              category: deriveCategory(match),
              riskScore: computeRiskScore(
                deriveCategory(match),
                match.exposureUsd,
                internal.settlementDate,
              ),
              assignedReviewer: null,
              status: "open",
              createdAt: nowIso(),
              updatedAt: nowIso(),
            }
          : null;

      setState((previous) => {
        let next: AppState = {
          ...previous,
          brokerConfirmations: previous.brokerConfirmations.map((item) =>
            item.id === confirmationId ? linked : item,
          ),
          exceptions: newException
            ? [newException, ...previous.exceptions]
            : previous.exceptions,
          auditLogs: appendAudit(
            previous,
            actor,
            "human",
            "Manual match linked",
            `Confirmation ${confirmation.confirmationRef} manually linked to ${internal.tradeId} at ${match.confidence}% confidence.`,
            {
              tradeId: internal.tradeId,
              previousStatus: "Unmatched",
              newStatus:
                match.status === "matched" ? "Matched" : "Exception",
            },
          ),
          notifications: appendNotification(
            previous,
            "Manual match completed",
            `${confirmation.confirmationRef} linked to ${internal.tradeId}.`,
            match.status === "matched" ? "success" : "warning",
            `/trades/${internal.id}`,
          ),
        };
        if (newException) {
          next = {
            ...next,
            notifications: appendNotification(
              next,
              "Exception created",
              `${newException.id} (${newException.category}) created from manual match.`,
              "warning",
              `/exceptions/${newException.id}`,
            ),
          };
        }
        return next;
      });

      return {
        status: match.status,
        confidence: match.confidence,
      };
    },
    [state],
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setState((previous) => ({
      ...previous,
      notifications: previous.notifications.map((item) =>
        item.id === notificationId ? { ...item, read: true } : item,
      ),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((previous) => ({
      ...previous,
      notifications: previous.notifications.map((item) => ({
        ...item,
        read: true,
      })),
    }));
  }, []);

  const updateSettings = useCallback(
    (settings: AppSettings, actor: string) => {
      setState((previous) => {
        const changed: string[] = [];
        (
          Object.keys(settings) as (keyof AppSettings)[]
        ).forEach((key) => {
          const oldValue = JSON.stringify(previous.settings[key]);
          const newValue = JSON.stringify(settings[key]);
          if (oldValue !== newValue) {
            changed.push(
              key === "riskThresholds"
                ? "risk thresholds"
                : key === "tolerances"
                  ? "matching tolerances"
                  : key === "workflow"
                    ? "workflow preferences"
                    : key === "notifications"
                      ? "notification preferences"
                      : key === "profile"
                        ? "profile"
                        : "application preferences",
            );
          }
        });
        return {
          ...previous,
          settings,
          auditLogs: appendAudit(
            previous,
            actor,
            "human",
            "Settings updated",
            changed.length > 0
              ? `Updated ${changed.join(", ")}.`
              : "Configuration saved without changes.",
            {
              previousStatus: "Previous configuration",
              newStatus: "Updated configuration",
            },
          ),
        };
      });
    },
    [],
  );

  const resetDemo = useCallback(() => {
    const fresh = createInitialState();
    setState(fresh);
  }, []);

  const actions = useMemo<AppActions>(
    () => ({
      addDocument,
      assignException,
      requestBrokerVerification,
      escalateException,
      resolveException,
      approveConfirmation,
      generateConfirmation,
      manualLink,
      markNotificationRead,
      markAllNotificationsRead,
      updateSettings,
      resetDemo,
    }),
    [
      addDocument,
      assignException,
      requestBrokerVerification,
      escalateException,
      resolveException,
      approveConfirmation,
      generateConfirmation,
      manualLink,
      markNotificationRead,
      markAllNotificationsRead,
      updateSettings,
      resetDemo,
    ],
  );

  const value = useMemo(() => ({ state, actions }), [state, actions]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function applyBrokerCorrection(
  trade: InternalTrade,
  broker: BrokerConfirmation,
  fields: string[],
): InternalTrade {
  const updated: InternalTrade = {
    ...trade,
    instrument: { ...trade.instrument },
  };
  fields.forEach((field) => {
    switch (field) {
      case "Trade ID":
        updated.tradeId = broker.tradeId;
        break;
      case "Instrument / Security":
        updated.instrument = { ...broker.instrument };
        break;
      case "Counterparty":
        updated.counterparty = broker.counterparty;
        break;
      case "Quantity":
        updated.quantity = broker.quantity;
        break;
      case "Price":
        updated.price = broker.price;
        break;
      case "Trade Date":
        updated.tradeDate = broker.tradeDate;
        break;
      case "Settlement Date":
        updated.settlementDate = broker.settlementDate;
        break;
      case "Currency":
        updated.currency = broker.currency;
        break;
      case "Transaction Type":
        updated.transactionType = broker.transactionType;
        break;
    }
  });
  return updated;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within AppProvider");
  }
  return context;
}


