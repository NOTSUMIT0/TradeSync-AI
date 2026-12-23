import type {
  AnalyticsBundle,
  AuditEventRead,
  ConfirmationDetail,
  ConfirmationRead,
  DeletionEntityType,
  DeletionRequestRead,
  DeletionRequestStatus,
  DocumentDetail,
  DocumentRead,
  ExceptionAnalytics,
  ExceptionDetail,
  ExceptionRead,
  ExplanationRead,
  MatchingAnalytics,
  MatchResultRead,
  OverviewAnalytics,
  PaginatedResponse,
  ProcessDocumentResponse,
  PublicSettingsRead,
  TokenResponse,
  TradeCreate,
  TradeRead,
  UserApprovalStatus,
  UserRead,
  UserRole,
} from "@/types";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1"
).replace(/\/$/, "");

const TOKEN_KEY = "tradesync-ai:access-token";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be unavailable in private browsing modes.
  }
}

function extractErrorMessage(status: number, body: unknown): string {
  if (body && typeof body === "object") {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (item && typeof item === "object") {
            const record = item as { msg?: string; loc?: unknown[] };
            const location = Array.isArray(record.loc)
              ? record.loc
                  .filter((part) => part !== "body" && part !== "query")
                  .join(".")
              : "";
            return location && record.msg
              ? `${location}: ${record.msg}`
              : record.msg;
          }
          return null;
        })
        .filter((item): item is string => Boolean(item));
      if (messages.length > 0) return messages.join("; ");
    }
  }
  return `Request failed with status ${status}`;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  auth?: boolean;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, formData, auth = true } = options;
  const headers: Record<string, string> = {};
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(
      "Unable to reach the TradeSync API. Check that the backend is running.",
      0,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  const payload: unknown = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const message = extractErrorMessage(response.status, payload);
    if (response.status === 401 && auth && path !== "/auth/login") {
      setToken(null);
      unauthorizedHandler?.();
    }
    throw new ApiError(message, response.status, payload);
  }
  return payload as T;
}

function queryString(params?: Record<string, unknown>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}

async function fetchAllPages<T>(
  buildPath: (page: number, pageSize: number) => string,
  pageSize: number,
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  let total = 0;
  do {
    const response = await request<PaginatedResponse<T>>(
      buildPath(page, pageSize),
    );
    items.push(...response.items);
    total = response.total;
    page += 1;
    if (response.items.length === 0) break;
  } while (items.length < total && page <= 500);
  return items;
}

// Auth -----------------------------------------------------------------------

export function registerUser(payload: {
  email: string;
  password: string;
  full_name: string;
  role: UserRole;
}): Promise<UserRead> {
  return request<UserRead>("/auth/register", {
    method: "POST",
    body: payload,
    auth: false,
  });
}

export function loginUser(payload: {
  email: string;
  password: string;
}): Promise<TokenResponse> {
  return request<TokenResponse>("/auth/login", {
    method: "POST",
    body: payload,
    auth: false,
  });
}

export function getCurrentUser(): Promise<UserRead> {
  return request<UserRead>("/auth/me");
}

export function listUsers(role?: UserRole): Promise<UserRead[]> {
  return request<UserRead[]>(`/auth/users${queryString({ role })}`);
}

export function listAdminUsers(params: {
  role?: UserRole;
  approval_status?: UserApprovalStatus;
  q?: string;
} = {}): Promise<UserRead[]> {
  return request<UserRead[]>(`/auth/admin/users${queryString({ ...params })}`);
}

export function approveUser(userId: string): Promise<UserRead> {
  return request<UserRead>(`/auth/admin/users/${userId}/approve`, {
    method: "POST",
  });
}

export function rejectUser(
  userId: string,
  reason?: string,
): Promise<UserRead> {
  return request<UserRead>(`/auth/admin/users/${userId}/reject`, {
    method: "POST",
    body: { reason: reason || null },
  });
}

export function getPublicSettings(): Promise<PublicSettingsRead> {
  return request<PublicSettingsRead>("/settings");
}

// Deletion approval workflow -------------------------------------------------

export function listDeletionRequests(params: {
  status?: DeletionRequestStatus;
  entity_type?: DeletionEntityType;
} = {}): Promise<DeletionRequestRead[]> {
  return request<DeletionRequestRead[]>(
    `/deletion-requests${queryString({ ...params })}`,
  );
}

export function requestDocumentDeletion(
  documentId: string,
  reason?: string,
): Promise<DeletionRequestRead> {
  return request<DeletionRequestRead>(
    `/documents/${documentId}/deletion-request`,
    { method: "POST", body: { reason: reason || null } },
  );
}

export function requestTradeDeletion(
  tradeId: string,
  reason?: string,
): Promise<DeletionRequestRead> {
  return request<DeletionRequestRead>(`/trades/${tradeId}/deletion-request`, {
    method: "POST",
    body: { reason: reason || null },
  });
}

export function approveDeletionRequest(
  requestId: string,
  note?: string,
): Promise<DeletionRequestRead> {
  return request<DeletionRequestRead>(
    `/deletion-requests/${requestId}/approve`,
    { method: "POST", body: { note: note || null } },
  );
}

export function rejectDeletionRequest(
  requestId: string,
  note?: string,
): Promise<DeletionRequestRead> {
  return request<DeletionRequestRead>(
    `/deletion-requests/${requestId}/reject`,
    { method: "POST", body: { note: note || null } },
  );
}

// Trades ---------------------------------------------------------------------

export interface TradeListParams {
  q?: string;
  counterparty?: string;
  status?: string;
  currency?: string;
  transaction_type?: string;
  asset_class?: string;
}

export function listTrades(
  params: TradeListParams & { page?: number; page_size?: number } = {},
): Promise<PaginatedResponse<TradeRead>> {
  return request<PaginatedResponse<TradeRead>>(
    `/trades${queryString({ ...params })}`,
  );
}

export function listAllTrades(params: TradeListParams = {}): Promise<TradeRead[]> {
  return fetchAllPages<TradeRead>(
    (page, page_size) =>
      `/trades${queryString({ ...params, page, page_size })}`,
    100,
  );
}

export function getTrade(tradeId: string): Promise<TradeRead> {
  return request<TradeRead>(`/trades/${tradeId}`);
}

export function createTrade(payload: TradeCreate): Promise<TradeRead> {
  return request<TradeRead>("/trades", { method: "POST", body: payload });
}

export function matchTrade(payload: {
  extracted_record_id: string;
  internal_trade_id?: string | null;
}): Promise<MatchResultRead> {
  return request<MatchResultRead>("/trades/match", {
    method: "POST",
    body: payload,
  });
}

// Documents ------------------------------------------------------------------

export function uploadDocument(
  file: File,
  category?: string,
  sourceType: "internal" | "external" = "external",
): Promise<DocumentRead> {
  const formData = new FormData();
  formData.append("file", file);
  if (category) formData.append("category", category);
  formData.append("source_type", sourceType);
  return request<DocumentRead>("/documents/upload", {
    method: "POST",
    formData,
  });
}

export function processDocument(
  documentId: string,
): Promise<ProcessDocumentResponse> {
  return request<ProcessDocumentResponse>(
    `/documents/${documentId}/process`,
    { method: "POST" },
  );
}

export function listDocuments(params: {
  q?: string;
  status?: string;
  format?: string;
  page?: number;
  page_size?: number;
} = {}): Promise<PaginatedResponse<DocumentRead>> {
  return request<PaginatedResponse<DocumentRead>>(
    `/documents${queryString({ ...params })}`,
  );
}

export function listAllDocuments(): Promise<DocumentRead[]> {
  return fetchAllPages<DocumentRead>(
    (page, page_size) => `/documents${queryString({ page, page_size })}`,
    100,
  );
}

export function getDocument(documentId: string): Promise<DocumentDetail> {
  return request<DocumentDetail>(`/documents/${documentId}`);
}

// Exceptions -----------------------------------------------------------------

export interface ExceptionListParams {
  q?: string;
  status?: string;
  category?: string;
  risk_level?: string;
  priority?: string;
  assigned_to_id?: string;
}

export function listExceptions(
  params: ExceptionListParams & { page?: number; page_size?: number } = {},
): Promise<PaginatedResponse<ExceptionRead>> {
  return request<PaginatedResponse<ExceptionRead>>(
    `/exceptions${queryString({ ...params })}`,
  );
}

export function listAllExceptions(
  params: ExceptionListParams = {},
): Promise<ExceptionRead[]> {
  return fetchAllPages<ExceptionRead>(
    (page, page_size) =>
      `/exceptions${queryString({ ...params, page, page_size })}`,
    100,
  );
}

export function getException(exceptionId: string): Promise<ExceptionDetail> {
  return request<ExceptionDetail>(`/exceptions/${exceptionId}`);
}

export function assignException(
  exceptionId: string,
  payload: { reviewer_id: string; note?: string | null },
): Promise<ExceptionRead> {
  return request<ExceptionRead>(`/exceptions/${exceptionId}/assign`, {
    method: "POST",
    body: payload,
  });
}

export function approveException(
  exceptionId: string,
  payload: { note?: string | null },
): Promise<ExceptionRead> {
  return request<ExceptionRead>(`/exceptions/${exceptionId}/approve`, {
    method: "POST",
    body: payload,
  });
}

export function resolveException(
  exceptionId: string,
  payload: {
    resolution_note: string;
    resolution_action?: string;
    apply_correction?: boolean;
  },
): Promise<ExceptionRead> {
  return request<ExceptionRead>(`/exceptions/${exceptionId}/resolve`, {
    method: "POST",
    body: payload,
  });
}

export function generateExceptionExplanation(
  exceptionId: string,
): Promise<ExplanationRead> {
  return request<ExplanationRead>(`/exceptions/${exceptionId}/explanation`, {
    method: "POST",
  });
}

// Confirmations --------------------------------------------------------------

export function listConfirmations(params: {
  status?: string;
  page?: number;
  page_size?: number;
} = {}): Promise<PaginatedResponse<ConfirmationRead>> {
  return request<PaginatedResponse<ConfirmationRead>>(
    `/confirmations${queryString({ ...params })}`,
  );
}

export function listAllConfirmations(
  params: { status?: string } = {},
): Promise<ConfirmationRead[]> {
  return fetchAllPages<ConfirmationRead>(
    (page, page_size) =>
      `/confirmations${queryString({ ...params, page, page_size })}`,
    100,
  );
}

export function getConfirmation(
  confirmationId: string,
): Promise<ConfirmationDetail> {
  return request<ConfirmationDetail>(`/confirmations/${confirmationId}`);
}

export function createConfirmation(payload: {
  trade_id: string;
  match_result_id?: string | null;
}): Promise<ConfirmationRead> {
  return request<ConfirmationRead>("/confirmations", {
    method: "POST",
    body: payload,
  });
}

export function approveConfirmation(
  confirmationId: string,
  payload: { note?: string | null } = {},
): Promise<ConfirmationRead> {
  return request<ConfirmationRead>(
    `/confirmations/${confirmationId}/approve`,
    { method: "POST", body: payload },
  );
}

export function generateConfirmation(
  confirmationId: string,
  payload: { note?: string | null } = {},
): Promise<ConfirmationRead> {
  return request<ConfirmationRead>(
    `/confirmations/${confirmationId}/generate`,
    { method: "POST", body: payload },
  );
}

// Analytics & audit ----------------------------------------------------------

export async function getAnalytics(): Promise<AnalyticsBundle> {
  const [overview, matching, exceptions] = await Promise.all([
    request<OverviewAnalytics>("/analytics/overview"),
    request<MatchingAnalytics>("/analytics/matching"),
    request<ExceptionAnalytics>("/analytics/exceptions"),
  ]);
  return { overview, matching, exceptions };
}

export interface AuditListParams {
  actor_id?: string;
  actor_name?: string;
  event_type?: string;
  entity_type?: string;
  entity_id?: string;
  trade_id?: string;
  date_from?: string;
  date_to?: string;
}

export function listAuditLogs(
  params: AuditListParams & { page?: number; page_size?: number } = {},
): Promise<PaginatedResponse<AuditEventRead>> {
  return request<PaginatedResponse<AuditEventRead>>(
    `/audit-logs${queryString({ ...params })}`,
  );
}

export function listAllAuditLogs(
  params: AuditListParams = {},
): Promise<AuditEventRead[]> {
  return fetchAllPages<AuditEventRead>(
    (page, page_size) =>
      `/audit-logs${queryString({ ...params, page, page_size })}`,
    200,
  );
}

export { API_BASE_URL };
