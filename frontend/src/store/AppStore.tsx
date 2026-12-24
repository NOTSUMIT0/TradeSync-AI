import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  AppSettings,
  AppState,
  ConfirmationRead,
  DocumentDetail,
  DocumentRead,
  ExceptionRead,
  ExtractedTradeRecordRead,
  MatchResultRead,
  PublicSettingsRead,
  TradeCreate,
  TradeRead,
  UserRead,
} from "@/types";
import {
  ApiError,
  approveConfirmation as apiApproveConfirmation,
  approveException as apiApproveException,
  assignException as apiAssignException,
  createConfirmation as apiCreateConfirmation,
  createTrade as apiCreateTrade,
  deleteDocument as apiDeleteDocument,
  deleteTrade as apiDeleteTrade,
  generateConfirmation as apiGenerateConfirmation,
  getAnalytics,
  getCurrentUser,
  getDocument,
  getException,
  getPublicSettings,
  listAllAuditLogs,
  listAllConfirmations,
  listAllDocuments,
  listAllExceptions,
  listAllTrades,
  listUsers,
  loginUser,
  matchTrade,
  processDocument as apiProcessDocument,
  registerUser,
  resolveException as apiResolveException,
  setToken,
  setUnauthorizedHandler,
  uploadDocument,
  getToken,
  type ProcessDocumentOptions,
} from "@/lib/api";
import { buildNotifications, toAuditEvent } from "@/lib/selectors";
import {
  DEFAULT_SETTINGS,
  loadReadNotificationIds,
  loadUiPreferences,
  saveReadNotificationIds,
  saveUiPreferences,
} from "@/lib/defaults";
import { setFxRates } from "@/lib/utils";

interface WorkspaceSnapshot {
  trades: TradeRead[];
  documents: DocumentRead[];
  documentDetails: Record<string, DocumentDetail>;
  extractedRecords: ExtractedTradeRecordRead[];
  matchResults: MatchResultRead[];
  exceptions: ExceptionRead[];
  confirmations: ConfirmationRead[];
  auditLogs: AppState["auditLogs"];
  analytics: AppState["analytics"];
  users: UserRead[];
  serverSettings: PublicSettingsRead | null;
}

export interface ResolvePayload {
  resolution_note: string;
  resolution_action?: string;
  apply_correction?: boolean;
}

export interface PreferencesUpdate {
  notifications?: Partial<AppSettings["notifications"]>;
  application?: Partial<AppSettings["application"]>;
}

interface AppActions {
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    role: "analyst" | "viewer";
  }) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  clearError: () => void;
  uploadAndProcessDocument: (
    file: File,
    category?: string,
    options?: ProcessDocumentOptions,
  ) => Promise<{
    document: DocumentRead;
    extractions: ExtractedTradeRecordRead[];
    match_results: MatchResultRead[];
    exception_ids: string[];
  }>;
  processDocument: (
    documentId: string,
    options?: ProcessDocumentOptions,
  ) =>
    Promise<{
      document: DocumentRead;
      extractions: ExtractedTradeRecordRead[];
      match_results: MatchResultRead[];
      exception_ids: string[];
    }>;
  createTrade: (payload: TradeCreate) => Promise<TradeRead>;
  deleteDocument: (documentId: string) => Promise<void>;
  deleteTrade: (
    tradeId: string,
    confirmReference: string,
    reason?: string,
  ) => Promise<void>;
  manualMatch: (
    extractedRecordId: string,
    internalTradeId?: string | null,
  ) => Promise<MatchResultRead>;
  assignException: (
    exceptionId: string,
    reviewerId: string,
    note?: string,
  ) => Promise<void>;
  approveException: (exceptionId: string, note?: string) => Promise<void>;
  resolveException: (
    exceptionId: string,
    payload: ResolvePayload,
  ) => Promise<void>;
  createConfirmation: (
    tradeId: string,
    matchResultId?: string | null,
  ) => Promise<ConfirmationRead>;
  approveConfirmation: (confirmationId: string, note?: string) => Promise<void>;
  generateConfirmation: (
    confirmationId: string,
    note?: string,
  ) => Promise<void>;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  updatePreferences: (update: PreferencesUpdate) => void;
}

interface AppContextValue {
  state: AppState;
  actions: AppActions;
}

const AppContext = createContext<AppContextValue | null>(null);

function createEmptyState(
  authStatus: AppState["authStatus"] = "loading",
): AppState {
  const prefs = loadUiPreferences();
  return {
    authStatus,
    currentUser: null,
    users: [],
    loading: false,
    error: null,
    serverSettings: null,
    trades: [],
    documents: [],
    documentDetails: {},
    extractedRecords: [],
    matchResults: [],
    exceptions: [],
    confirmations: [],
    auditLogs: [],
    analytics: null,
    notifications: [],
    readNotificationIds: loadReadNotificationIds(),
    settings: {
      ...DEFAULT_SETTINGS,
      notifications: prefs.notifications,
      application: prefs.application,
    },
  };
}

function buildSettings(
  server: PublicSettingsRead | null,
  user: UserRead | null,
  previous: AppSettings,
): AppSettings {
  const base: AppSettings = {
    ...previous,
    profile: user
      ? {
          name: user.full_name,
          email: user.email,
          role: user.role,
          team: "Operations",
        }
      : previous.profile,
  };
  if (!server) return base;
  return {
    ...base,
    riskThresholds: {
      high: server.risk_thresholds.high,
      critical: server.risk_thresholds.critical,
    },
    tolerances: {
      pricePct: Number(server.matching_tolerances.price_pct),
      quantityUnits: Number(server.matching_tolerances.quantity_units),
      settlementDays: server.matching_tolerances.settlement_days,
      tradeDateDays: server.matching_tolerances.trade_date_days ?? 0,
    },
    workflow: {
      ...base.workflow,
      requireDualApproval: server.require_dual_approval,
    },
  };
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  items.forEach((item) => map.set(item.id, item));
  return [...map.values()];
}

async function fetchWorkspace(): Promise<WorkspaceSnapshot> {
  const [
    trades,
    documents,
    exceptions,
    confirmations,
    auditLogs,
    analytics,
    users,
    serverSettings,
  ] = await Promise.all([
    listAllTrades(),
    listAllDocuments(),
    listAllExceptions(),
    listAllConfirmations(),
    listAllAuditLogs(),
    getAnalytics(),
    listUsers(),
    getPublicSettings(),
  ]);

  const details = await Promise.all(
    documents.map((document) =>
      getDocument(document.id).catch(() => null),
    ),
  );
  const documentDetails: Record<string, DocumentDetail> = {};
  const extractedRecords: ExtractedTradeRecordRead[] = [];
  const matchResults: MatchResultRead[] = [];
  details.forEach((detail) => {
    if (!detail) return;
    documentDetails[detail.id] = detail;
    extractedRecords.push(...detail.extracted_records);
    matchResults.push(...detail.match_results);
  });

  const knownMatchIds = new Set(matchResults.map((item) => item.id));
  const knownRecordIds = new Set(extractedRecords.map((item) => item.id));
  const missingExceptions = exceptions.filter(
    (exception) => !knownMatchIds.has(exception.match_result_id),
  );
  if (missingExceptions.length > 0) {
    const extraDetails = await Promise.all(
      missingExceptions.map((exception) =>
        getException(exception.id).catch(() => null),
      ),
    );
    extraDetails.forEach((detail) => {
      if (!detail) return;
      matchResults.push(detail.match_result);
      if (!knownRecordIds.has(detail.extracted_record.id)) {
        extractedRecords.push(detail.extracted_record);
        knownRecordIds.add(detail.extracted_record.id);
      }
    });
  }

  // Attach exception detail match results to existing document details so
  // document previews and trade views share one deduplicated match index.
  const dedupedMatches = uniqueById(matchResults);
  const extraByDocument = new Map<string, MatchResultRead[]>();
  dedupedMatches.forEach((match) => {
    const record = extractedRecords.find(
      (item) => item.id === match.extracted_record_id,
    );
    if (!record) return;
    const detail = documentDetails[record.document_id];
    if (!detail) return;
    if (!detail.match_results.some((item) => item.id === match.id)) {
      const list = extraByDocument.get(detail.id) ?? [];
      list.push(match);
      extraByDocument.set(detail.id, list);
    }
  });
  extraByDocument.forEach((list, documentId) => {
    const detail = documentDetails[documentId];
    if (detail) {
      documentDetails[documentId] = {
        ...detail,
        match_results: [...detail.match_results, ...list],
      };
    }
  });

  return {
    trades,
    documents,
    documentDetails,
    extractedRecords: uniqueById(extractedRecords),
    matchResults: dedupedMatches,
    exceptions,
    confirmations,
    auditLogs: auditLogs.map(toAuditEvent),
    analytics,
    users,
    serverSettings,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Unexpected error while contacting the API.";
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [baseState, setBaseState] = useState<AppState>(() =>
    createEmptyState(getToken() ? "loading" : "unauthenticated"),
  );
  const stateRef = useRef(baseState);
  stateRef.current = baseState;

  const applyWorkspace = useCallback(
    (previous: AppState, snapshot: WorkspaceSnapshot, user: UserRead): AppState => {
      if (snapshot.serverSettings) {
        setFxRates(snapshot.serverSettings.fx_rates);
      }
      return {
        ...previous,
        currentUser: user,
        users: snapshot.users,
        serverSettings: snapshot.serverSettings,
        trades: snapshot.trades,
        documents: snapshot.documents,
        documentDetails: snapshot.documentDetails,
        extractedRecords: snapshot.extractedRecords,
        matchResults: snapshot.matchResults,
        exceptions: snapshot.exceptions,
        confirmations: snapshot.confirmations,
        auditLogs: snapshot.auditLogs,
        analytics: snapshot.analytics,
        settings: buildSettings(
          snapshot.serverSettings,
          user,
          previous.settings,
        ),
        loading: false,
        error: null,
      };
    },
    [],
  );

  const refresh = useCallback(async () => {
    const user = stateRef.current.currentUser;
    if (!user) return;
    try {
      const snapshot = await fetchWorkspace();
      setBaseState((previous) =>
        applyWorkspace(previous, snapshot, user),
      );
    } catch (error) {
      setBaseState((previous) => ({
        ...previous,
        error: errorMessage(error),
      }));
      throw error;
    }
  }, [applyWorkspace]);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        const response = await loginUser({ email, password });
        setToken(response.access_token);
        setBaseState((previous) => ({ ...previous, loading: true, error: null }));
        const snapshot = await fetchWorkspace();
        setBaseState((previous) => ({
          ...applyWorkspace(previous, snapshot, response.user),
          authStatus: "authenticated",
          loading: false,
          error: null,
        }));
      } catch (error) {
        setToken(null);
        setBaseState((previous) => ({
          ...previous,
          authStatus: "unauthenticated",
          loading: false,
          error: errorMessage(error),
        }));
        throw error;
      }
    },
    [applyWorkspace],
  );

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      full_name: string;
      role: "analyst" | "viewer";
    }) => {
      try {
        await registerUser(payload);
        await login(payload.email, payload.password);
      } catch (error) {
        setBaseState((previous) => ({
          ...previous,
          authStatus: "unauthenticated",
          loading: false,
          error: errorMessage(error),
        }));
        throw error;
      }
    },
    [login],
  );

  const logout = useCallback(() => {
    setToken(null);
    const empty = createEmptyState("unauthenticated");
    empty.readNotificationIds = stateRef.current.readNotificationIds;
    empty.settings = {
      ...empty.settings,
      notifications: stateRef.current.settings.notifications,
      application: stateRef.current.settings.application,
    };
    setBaseState(empty);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      const token = getToken();
      if (!token) {
        setBaseState((previous) => ({
          ...previous,
          authStatus: "unauthenticated",
          loading: false,
        }));
        return;
      }
      setBaseState((previous) => ({ ...previous, loading: true }));
      try {
        const user = await getCurrentUser();
        const snapshot = await fetchWorkspace();
        if (cancelled) return;
        setBaseState((previous) => ({
          ...applyWorkspace(previous, snapshot, user),
          authStatus: "authenticated",
          loading: false,
          error: null,
        }));
      } catch (error) {
        if (cancelled) return;
        setToken(null);
        const isAuthFailure = error instanceof ApiError && error.status === 401;
        setBaseState((previous) => ({
          ...previous,
          authStatus: "unauthenticated",
          loading: false,
          currentUser: null,
          error: isAuthFailure ? null : errorMessage(error),
        }));
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyWorkspace]);

  const uploadAndProcessDocument = useCallback(
    async (file: File, category?: string, options?: ProcessDocumentOptions) => {
      const document = await uploadDocument(file, category);
      try {
        const result = await apiProcessDocument(document.id, options);
        await refresh();
        return result;
      } catch (error) {
        await refresh().catch(() => undefined);
        throw error;
      }
    },
    [refresh],
  );

  const processDocument = useCallback(
    async (documentId: string, options?: ProcessDocumentOptions) => {
      const result = await apiProcessDocument(documentId, options);
      await refresh();
      return result;
    },
    [refresh],
  );

  const createTrade = useCallback(
    async (payload: TradeCreate) => {
      const trade = await apiCreateTrade(payload);
      await refresh();
      return trade;
    },
    [refresh],
  );

  const deleteDocument = useCallback(
    async (documentId: string) => {
      await apiDeleteDocument(documentId);
      await refresh();
    },
    [refresh],
  );

  const deleteTrade = useCallback(
    async (tradeId: string, confirmReference: string, reason?: string) => {
      await apiDeleteTrade(tradeId, confirmReference, reason);
      await refresh();
    },
    [refresh],
  );

  const manualMatch = useCallback(
    async (extractedRecordId: string, internalTradeId?: string | null) => {
      const result = await matchTrade({
        extracted_record_id: extractedRecordId,
        internal_trade_id: internalTradeId ?? undefined,
      });
      await refresh();
      return result;
    },
    [refresh],
  );

  const assignException = useCallback(
    async (exceptionId: string, reviewerId: string, note?: string) => {
      await apiAssignException(exceptionId, {
        reviewer_id: reviewerId,
        note: note || null,
      });
      await refresh();
    },
    [refresh],
  );

  const approveException = useCallback(
    async (exceptionId: string, note?: string) => {
      await apiApproveException(exceptionId, { note: note || null });
      await refresh();
    },
    [refresh],
  );

  const resolveException = useCallback(
    async (exceptionId: string, payload: ResolvePayload) => {
      await apiResolveException(exceptionId, {
        resolution_note: payload.resolution_note,
        resolution_action: payload.resolution_action ?? "accepted",
        apply_correction: payload.apply_correction ?? false,
      });
      await refresh();
    },
    [refresh],
  );

  const createConfirmation = useCallback(
    async (tradeId: string, matchResultId?: string | null) => {
      const result = await apiCreateConfirmation({
        trade_id: tradeId,
        match_result_id: matchResultId ?? null,
      });
      await refresh();
      return result;
    },
    [refresh],
  );

  const approveConfirmation = useCallback(
    async (confirmationId: string, note?: string) => {
      await apiApproveConfirmation(confirmationId, { note: note || null });
      await refresh();
    },
    [refresh],
  );

  const generateConfirmation = useCallback(
    async (confirmationId: string, note?: string) => {
      await apiGenerateConfirmation(confirmationId, { note: note || null });
      await refresh();
    },
    [refresh],
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setBaseState((previous) => {
      if (previous.readNotificationIds.includes(notificationId)) {
        return previous;
      }
      const readNotificationIds = [
        ...previous.readNotificationIds,
        notificationId,
      ].slice(-300);
      saveReadNotificationIds(readNotificationIds);
      return { ...previous, readNotificationIds };
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setBaseState((previous) => {
      const notifications = buildNotifications(previous);
      const ids = new Set([
        ...previous.readNotificationIds,
        ...notifications.map((item) => item.id),
      ]);
      const readNotificationIds = [...ids].slice(-300);
      saveReadNotificationIds(readNotificationIds);
      return { ...previous, readNotificationIds };
    });
  }, []);

  const updatePreferences = useCallback((update: PreferencesUpdate) => {
    setBaseState((previous) => {
      const notifications = {
        ...previous.settings.notifications,
        ...update.notifications,
      };
      const application = {
        ...previous.settings.application,
        ...update.application,
      };
      saveUiPreferences({ notifications, application });
      return {
        ...previous,
        settings: {
          ...previous.settings,
          notifications,
          application,
        },
      };
    });
  }, []);

  const clearError = useCallback(() => {
    setBaseState((previous) =>
      previous.error === null ? previous : { ...previous, error: null },
    );
  }, []);

  const actions = useMemo<AppActions>(
    () => ({
      login,
      register,
      logout,
      refresh,
      clearError,
      uploadAndProcessDocument,
      processDocument,
      createTrade,
      deleteDocument,
      deleteTrade,
      manualMatch,
      assignException,
      approveException,
      resolveException,
      createConfirmation,
      approveConfirmation,
      generateConfirmation,
      markNotificationRead,
      markAllNotificationsRead,
      updatePreferences,
    }),
    [
      login,
      register,
      logout,
      refresh,
      clearError,
      uploadAndProcessDocument,
      processDocument,
      createTrade,
      deleteDocument,
      deleteTrade,
      manualMatch,
      assignException,
      approveException,
      resolveException,
      createConfirmation,
      approveConfirmation,
      generateConfirmation,
      markNotificationRead,
      markAllNotificationsRead,
      updatePreferences,
    ],
  );

  const state = useMemo<AppState>(
    () => ({
      ...baseState,
      notifications: buildNotifications(baseState),
    }),
    [baseState],
  );

  const value = useMemo(() => ({ state, actions }), [state, actions]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within AppProvider");
  }
  return context;
}
