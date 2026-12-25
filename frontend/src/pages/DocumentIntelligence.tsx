import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { Link } from "react-router-dom";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FileCode2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Loader2,
  Mail,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type {
  DocumentFormat,
  DocumentRead,
  ExtractedTradeRecordRead,
  MatchResultRead,
  TradeCreate,
  TradeRead,
} from "@/types";
import { useApp } from "@/store/AppStore";
import {
  getDocumentRows,
  toExtractedRecordView,
  toMatchResult,
  type DocumentRow,
} from "@/lib/selectors";
import {
  cn,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatPercent,
  formatShortDate,
  timeAgo,
} from "@/lib/utils";
import { PageHeader } from "@/components/common/PageHeader";
import { Button, buttonStyles } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import {
  ConfidencePill,
  FieldStatusBadge,
  FormatBadge,
  MatchStatusBadge,
} from "@/components/common/badges";

const MAX_SIZE_MB = 10;
const ACCEPTED_EXTENSIONS: Record<string, DocumentFormat> = {
  pdf: "PDF",
  xlsx: "XLSX",
  xls: "XLSX",
  csv: "CSV",
  eml: "EML",
  msg: "MSG",
  txt: "TXT",
  swift: "SWIFT",
  png: "IMAGE",
  jpg: "IMAGE",
  jpeg: "IMAGE",
};

const PIPELINE_STEPS = [
  "Records received",
  "Classification and validation",
  "Extraction and normalisation",
  "Field-level comparison",
  "Exception evaluation",
  "Reconciliation complete",
];

function formatFromFile(file: File): DocumentFormat | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return ACCEPTED_EXTENSIONS[extension] ?? null;
}

function categoryForFormat(format: DocumentFormat): string {
  switch (format) {
    case "PDF":
      return "PDF broker confirmation";
    case "XLSX":
    case "CSV":
      return "Excel / spreadsheet";
    case "EML":
    case "MSG":
      return "Email confirmation";
    case "SWIFT":
      return "SWIFT message";
    case "IMAGE":
      return "Scanned confirmation";
    case "TXT":
      return "Text confirmation";
  }
}

function docIcon(format: DocumentFormat) {
  if (format === "XLSX" || format === "CSV") return FileSpreadsheet;
  if (format === "EML" || format === "MSG") return Mail;
  if (format === "SWIFT") return FileCode2;
  return FileText;
}

function statusVariant(status: DocumentRow["status"]): BadgeProps["variant"] {
  if (status === "processed") return "success";
  if (status === "processing" || status === "uploaded") return "neutral";
  return "danger";
}

function statusLabel(status: DocumentRow["status"]): string {
  if (status === "uploaded") return "Uploaded";
  if (status === "processing") return "Processing";
  if (status === "processed") return "Processed";
  return "Failed";
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function tradeFields(trade: TradeRead): { label: string; value: string }[] {
  const quantity = Number(trade.quantity);
  const price = Number(trade.price);
  return [
    { label: "Trade ID", value: trade.trade_reference },
    { label: "Instrument", value: `${trade.instrument_name} (${trade.instrument_ticker})` },
    { label: "Counterparty", value: trade.counterparty.name },
    { label: "Quantity", value: formatNumber(quantity) },
    { label: "Price", value: formatMoney(price, trade.currency, { decimals: 4 }) },
    { label: "Notional", value: formatMoney(quantity * price, trade.currency, { compact: true }) },
    { label: "Trade date", value: formatDate(trade.trade_date) },
    { label: "Settlement", value: formatDate(trade.settlement_date) },
    { label: "Side", value: trade.transaction_type },
    { label: "Currency", value: trade.currency },
  ];
}

function buildTradePayload(
  extraction: ExtractedTradeRecordRead,
  actorName: string,
): TradeCreate | string {
  const missing: string[] = [];
  const tradeReference = extraction.trade_reference?.trim() ?? "";
  const instrumentName = extraction.instrument_name?.trim() ?? "";
  const instrumentTicker = extraction.instrument_ticker?.trim() ?? "";
  const counterparty = extraction.counterparty_name?.trim() ?? "";
  const currency = (extraction.currency ?? "").trim().toUpperCase();
  const tradeDate = extraction.trade_date?.trim() ?? "";
  const settlementDate = extraction.settlement_date?.trim() ?? "";
  const quantity = extraction.quantity === null ? NaN : Number(extraction.quantity);
  const price = extraction.price === null ? NaN : Number(extraction.price);
  const transactionType =
    extraction.transaction_type === "Buy" || extraction.transaction_type === "Sell"
      ? extraction.transaction_type
      : null;

  if (!tradeReference) missing.push("trade reference");
  if (!instrumentName) missing.push("instrument name");
  if (!instrumentTicker) missing.push("instrument ticker");
  if (!counterparty) missing.push("counterparty");
  if (!Number.isFinite(quantity) || quantity <= 0) missing.push("quantity");
  if (!Number.isFinite(price) || price <= 0) missing.push("price");
  if (!/^[A-Z]{3}$/.test(currency)) missing.push("currency");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)) missing.push("trade date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(settlementDate)) missing.push("settlement date");
  if (!transactionType) missing.push("transaction type");

  if (missing.length > 0) {
    return `Internal record extraction is incomplete. Missing: ${missing.join(", ")}. Upload a complete record or select an existing trade.`;
  }

  return {
    trade_reference: tradeReference,
    instrument_name: instrumentName,
    instrument_ticker: instrumentTicker,
    instrument_isin: extraction.instrument_isin?.trim() || null,
    asset_class: extraction.asset_class?.trim() || null,
    counterparty,
    quantity: String(quantity),
    price: String(price),
    currency,
    trade_date: tradeDate,
    settlement_date: settlementDate,
    transaction_type: transactionType as "Buy" | "Sell",
    desk: "Document Intelligence",
    trader: actorName || null,
  };
}

interface ReconciliationResult {
  document: DocumentRead;
  extracted: ExtractedTradeRecordRead;
  match: MatchResultRead;
  exceptionId: string | null;
  internalTradeId: string | null;
  internalTradeLabel: string;
  internalFields: { label: string; value: string }[];
  createdInternal: boolean;
}

export function DocumentIntelligencePage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const externalInputRef = useRef<HTMLInputElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const progressTimer = useRef<number | null>(null);
  const role = state.currentUser?.role;
  const canProcess = role === "admin" || role === "ops_manager" || role === "analyst";

  const documents = useMemo(() => getDocumentRows(state), [state]);
  const [tab, setTab] = useState<"all" | "uploads" | "broker">("all");
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<DocumentRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRow | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const [externalFile, setExternalFile] = useState<File | null>(null);
  const [externalDragging, setExternalDragging] = useState(false);
  const [internalMode, setInternalMode] = useState<"existing" | "upload">("upload");
  const [selectedTradeId, setSelectedTradeId] = useState("");
  const [internalFile, setInternalFile] = useState<File | null>(null);
  const [internalDragging, setInternalDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [result, setResult] = useState<ReconciliationResult | null>(null);

  useEffect(() => {
    return () => {
      if (progressTimer.current) window.clearInterval(progressTimer.current);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((document) => {
      if (tab === "uploads" && document.source !== "upload") return false;
      if (tab === "broker" && document.source !== "broker") return false;
      if (formatFilter !== "all" && document.format !== formatFilter) return false;
      if (statusFilter !== "all" && document.status !== statusFilter) return false;
      if (!q) return true;
      return [
        document.fileName,
        document.counterparty,
        document.confirmationRef ?? "",
        document.linkedTradeId ?? "",
        document.category,
        document.errorMessage ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [documents, formatFilter, query, statusFilter, tab]);

  const stats = useMemo(() => {
    const processed = documents.filter((item) => item.status === "processed");
    return {
      total: documents.length,
      processed: processed.length,
      failed: documents.filter((item) => item.status === "failed").length,
      average:
        processed.length === 0
          ? 0
          : processed.reduce((total, item) => total + item.confidence, 0) /
            processed.length,
    };
  }, [documents]);

  const associatedTradeIds = useMemo(
    () =>
      new Set(
        state.matchResults
          .map((match) => match.internal_trade_id)
          .filter((value): value is string => Boolean(value)),
      ),
    [state.matchResults],
  );
  const availableTrades = useMemo(
    () =>
      state.trades.filter((trade) => !associatedTradeIds.has(trade.id)),
    [associatedTradeIds, state.trades],
  );
  const selectedTrade = useMemo(
    () =>
      state.trades.find((trade) => trade.id === selectedTradeId) ?? null,
    [selectedTradeId, state.trades],
  );

  const clearResult = useCallback(() => {
    if (progressTimer.current) {
      window.clearInterval(progressTimer.current);
      progressTimer.current = null;
    }
    setResult(null);
    setProgress(0);
    setStageIndex(0);
  }, []);

  const validateFile = useCallback(
    (file: File, label: string): boolean => {
      const format = formatFromFile(file);
      if (!format) {
        toast({
          title: "Unsupported file format",
          description:
            "Use PDF, XLSX/XLS, CSV, EML, MSG, TXT, SWIFT or image files.",
          type: "error",
        });
        return false;
      }
      const maxMb = state.serverSettings?.max_upload_size_mb ?? MAX_SIZE_MB;
      if (file.size > maxMb * 1024 * 1024) {
        toast({
          title: "File too large",
          description: `${label} exceeds the ${maxMb} MB maximum document size.`,
          type: "error",
        });
        return false;
      }
      return true;
    },
    [state.serverSettings?.max_upload_size_mb, toast],
  );

  const selectExternalFile = useCallback(
    (file: File) => {
      if (!validateFile(file, file.name)) return;
      clearResult();
      setExternalFile(file);
    },
    [clearResult, validateFile],
  );

  const selectInternalFile = useCallback(
    (file: File) => {
      if (!validateFile(file, file.name)) return;
      clearResult();
      setInternalMode("upload");
      setInternalFile(file);
    },
    [clearResult, validateFile],
  );

  const onExternalDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setExternalDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file && canProcess && !processing) selectExternalFile(file);
  };

  const onInternalDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setInternalDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file && canProcess && !processing) selectInternalFile(file);
  };

  const resetAll = () => {
    if (processing) return;
    clearResult();
    setExternalFile(null);
    setInternalFile(null);
    setSelectedTradeId("");
    setExternalDragging(false);
    setInternalDragging(false);
    if (externalInputRef.current) externalInputRef.current.value = "";
    if (internalInputRef.current) internalInputRef.current.value = "";
  };

  const processAndReconcile = async () => {
    if (!canProcess || processing) return;
    if (!externalFile) {
      toast({
        title: "External record required",
        description: "Upload an external broker confirmation before reconciling.",
        type: "warning",
      });
      return;
    }
    if (internalMode === "existing" && !selectedTradeId) {
      toast({
        title: "Internal record required",
        description: "Select the corresponding internal trade record.",
        type: "warning",
      });
      return;
    }
    if (internalMode === "upload" && !internalFile) {
      toast({
        title: "Internal record required",
        description: "Upload the corresponding internal trade record.",
        type: "warning",
      });
      return;
    }

    setProcessing(true);
    setProgress(6);
    setStageIndex(0);
    setResult(null);

    let active = true;
    progressTimer.current = window.setInterval(() => {
      setProgress((current) => {
        const next = current >= 92 ? current : current + Math.max(1, (92 - current) / 10);
        if (active) {
          setStageIndex(
            Math.min(PIPELINE_STEPS.length - 2, Math.floor((next / 100) * PIPELINE_STEPS.length)),
          );
        }
        return next;
      });
    }, 240);

    let createdInternalTrade: TradeRead | null = null;
    try {
      let internalTrade: TradeRead | null = null;
      let createdInternal = false;

      if (internalMode === "existing") {
        internalTrade = state.trades.find((item) => item.id === selectedTradeId) ?? null;
        if (!internalTrade) {
          throw new Error("The selected internal trade record was not found.");
        }
      } else if (internalFile) {
        const internalFormat = formatFromFile(internalFile);
        if (!internalFormat) throw new Error("Unsupported internal record format.");
        const internalResponse = await actions.uploadAndProcessDocument(
          internalFile,
          "Internal trade record",
          { skip_matching: true },
        );
        const extraction = internalResponse.extractions[0];
        if (!extraction) {
          throw new Error(
            "No internal trade fields could be extracted from the uploaded record.",
          );
        }
        const payload = buildTradePayload(
          extraction,
          state.currentUser?.full_name ?? "",
        );
        if (typeof payload === "string") throw new Error(payload);
        internalTrade = await actions.createTrade(payload);
        createdInternalTrade = internalTrade;
        createdInternal = true;
      }
      if (!internalTrade) {
        throw new Error("The internal trade record is required.");
      }

      const externalFormat = formatFromFile(externalFile) ?? "PDF";
      const response = await actions.uploadAndProcessDocument(
        externalFile,
        categoryForFormat(externalFormat),
        { internal_trade_id: internalTrade.id },
      );
      const extraction = response.extractions[0];
      const match = response.match_results[0];
      if (!extraction) {
        throw new Error(
          "No external trade fields could be extracted from the broker confirmation.",
        );
      }
      if (!match) {
        throw new Error("The matching engine did not return a reconciliation result.");
      }

      if (progressTimer.current) {
        window.clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      active = false;
      setProgress(100);
      setStageIndex(PIPELINE_STEPS.length - 1);
      setResult({
        document: response.document,
        extracted: extraction,
        match,
        exceptionId: response.exception_ids[0] ?? match.exception_id ?? null,
        internalTradeId: internalTrade.id,
        internalTradeLabel: internalTrade.trade_reference,
        internalFields: tradeFields(internalTrade),
        createdInternal,
      });
      const matched = match.status === "matched";
      toast({
        title: matched
          ? "Records reconciled"
          : "Reconciliation complete with exception",
        description: matched
          ? `${response.document.file_name} matched ${internalTrade.trade_reference} with ${Number(match.confidence).toFixed(1)}% confidence.`
          : `${response.document.file_name} was compared against ${internalTrade.trade_reference}; discrepancies require review.`,
        type: matched ? "success" : "warning",
      });
    } catch (error) {
      if (progressTimer.current) {
        window.clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      active = false;
      if (createdInternalTrade) {
        await actions
          .deleteTrade(
            createdInternalTrade.id,
            createdInternalTrade.trade_reference,
            "Automatic cleanup after failed reconciliation",
          )
          .catch(() => undefined);
      }
      setProgress(0);
      setStageIndex(0);
      toast({
        title: "Reconciliation failed",
        description:
          error instanceof Error
            ? error.message
            : "The records could not be processed and reconciled.",
        type: "error",
      });
    } finally {
      setProcessing(false);
    }
  };

  const reprocess = async (document: DocumentRow) => {
    try {
      await actions.processDocument(document.id);
      toast({
        title: "Document reprocessed",
        description: `${document.fileName} was reprocessed by the backend.`,
        type: "success",
      });
    } catch (error) {
      toast({
        title: "Reprocess failed",
        description:
          error instanceof Error ? error.message : "Unable to reprocess document.",
        type: "error",
      });
    }
  };

  const confirmDeleteDocument = async () => {
    if (!deleteTarget || !canProcess || deletingDoc) return;
    setDeletingDoc(true);
    try {
      await actions.deleteDocument(deleteTarget.id);
      if (selected?.id === deleteTarget.id) setSelected(null);
      toast({
        title: "Document deleted",
        description: `${deleteTarget.fileName} was removed and recorded in the audit trail.`,
        type: "success",
      });
      setDeleteTarget(null);
    } catch (error) {
      toast({
        title: "Deletion failed",
        description:
          error instanceof Error
            ? error.message
            : "The document could not be deleted.",
        type: "error",
      });
    } finally {
      setDeletingDoc(false);
    }
  };

  const columns = useMemo<ColumnDef<DocumentRow>[]>(
    () => [
      {
        id: "file",
        header: "Document",
        accessorFn: (row) => row.fileName,
        cell: ({ row }) => {
          const Icon = docIcon(row.original.format);
          return (
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.025] text-slate-400">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-slate-200">
                  {row.original.fileName}
                </p>
                <p className="mt-0.5 text-[9px] text-slate-600">
                  {row.original.sizeKb} KB ·{" "}
                  {row.original.confirmationRef ?? "Uploaded document"}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        id: "format",
        header: "Format",
        accessorFn: (row) => row.format,
        cell: ({ row }) => <FormatBadge format={row.original.format} />,
      },
      {
        id: "category",
        header: "Category",
        accessorFn: (row) => row.category,
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">{row.original.category}</p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {row.original.source === "broker" ? "Matched confirmation" : "Manual upload"}
            </p>
          </div>
        ),
      },
      {
        id: "counterparty",
        header: "Counterparty",
        accessorFn: (row) => row.counterparty,
        cell: ({ row }) => (
          <span className="text-[11px] text-slate-300">
            {row.original.counterparty}
          </span>
        ),
      },
      {
        id: "received",
        header: "Received",
        accessorFn: (row) => row.receivedAt,
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">
              {formatShortDate(row.original.receivedAt)}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {timeAgo(row.original.receivedAt)}
            </p>
          </div>
        ),
      },
      {
        id: "linked",
        header: "Matched trade",
        enableSorting: false,
        cell: ({ row }) => {
          const trade = row.original.linkedTradeId
            ? state.trades.find((item) => item.id === row.original.linkedTradeId)
            : null;
          return trade ? (
            <Link
              to={`/trades/${trade.id}`}
              onClick={(event) => event.stopPropagation()}
              className="font-mono text-[10px] text-slate-300 transition hover:text-white"
            >
              {trade.trade_reference}
            </Link>
          ) : row.original.status === "failed" ? (
            <Badge variant="danger" className="text-[9px]">
              Failed
            </Badge>
          ) : (
            <Badge variant="neutral" className="text-[9px]">
              Unlinked
            </Badge>
          );
        },
      },
      {
        id: "confidence",
        header: "Extraction",
        accessorFn: (row) => row.confidence,
        cell: ({ row }) => <ConfidencePill value={row.original.confidence} size="sm" />,
      },
      {
        id: "status",
        header: "Status",
        accessorFn: (row) => row.status,
        cell: ({ row }) => (
          <Badge variant={statusVariant(row.original.status)} className="capitalize">
            {statusLabel(row.original.status)}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            {canProcess ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setDeleteTarget(row.original);
                }}
                title="Delete ingested document"
                aria-label={`Delete ${row.original.fileName}`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-slate-500 transition hover:border-critical-500/30 hover:bg-critical-500/10 hover:text-critical-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <ChevronRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-slate-300" />
          </div>
        ),
      },
    ],
    [canProcess, state.trades],
  );

  const maxUploadMb = state.serverSettings?.max_upload_size_mb ?? MAX_SIZE_MB;
  const externalFormat = externalFile ? formatFromFile(externalFile) : null;
  const internalFormat = internalFile ? formatFromFile(internalFile) : null;

  const resultView = result ? toMatchResult(result.match) : null;
  const externalView = result ? toExtractedRecordView(result.extracted, state) : null;
  const matchedCount = resultView
    ? resultView.fields.filter(
        (field) => field.status === "match" || field.status === "partial",
      ).length
    : 0;
  const mismatchCount = resultView
    ? resultView.fields.filter((field) => field.status === "mismatch").length
    : 0;
  const missingCount = resultView
    ? resultView.fields.filter((field) => field.status === "missing").length
    : 0;

  const canSubmit =
    canProcess &&
    !processing &&
    result === null &&
    externalFile !== null &&
    (internalMode === "existing"
      ? selectedTradeId !== ""
      : internalFile !== null);

  const externalStatus = result
    ? resultView?.status === "matched"
      ? "Reconciled"
      : "Exception"
    : externalFile
      ? "Ready"
      : "Required";
  const externalBadgeVariant: BadgeProps["variant"] = result
    ? resultView?.status === "matched"
      ? "success"
      : "warning"
    : externalFile
      ? "neutral"
      : "outline";

  const internalStatus = result
    ? resultView?.status === "matched"
      ? "Reconciled"
      : "Exception"
    : internalMode === "existing"
      ? selectedTradeId
        ? "Selected"
        : "Required"
      : internalFile
        ? "Ready"
        : "Required";
  const internalBadgeVariant: BadgeProps["variant"] = result
    ? resultView?.status === "matched"
      ? "success"
      : "warning"
    : (internalMode === "existing" && selectedTradeId) || internalFile
      ? "neutral"
      : "outline";

  return (
    <div>
      <PageHeader
        eyebrow="Document intake and reconciliation"
        title="Document intelligence"
        description="Upload an external broker confirmation alongside the corresponding internal trade record and reconcile both records in a single deterministic matching run."
      />

      <input
        ref={externalInputRef}
        type="file"
        accept=".pdf,.xlsx,.xls,.csv,.eml,.msg,.txt,.swift,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) selectExternalFile(file);
          event.target.value = "";
        }}
      />
      <input
        ref={internalInputRef}
        type="file"
        accept=".pdf,.xlsx,.xls,.csv,.eml,.msg,.txt,.swift,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) selectInternalFile(file);
          event.target.value = "";
        }}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Documents ingested", value: stats.total, tone: "text-slate-100" },
          { label: "Processed", value: stats.processed, tone: "text-positive-400" },
          { label: "Failed", value: stats.failed, tone: stats.failed > 0 ? "text-critical-400" : "text-slate-100" },
          {
            label: "Avg. extraction confidence",
            value: `${stats.average.toFixed(1)}%`,
            tone: "text-slate-100",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-white/[0.07] bg-ink-900 px-4 py-3"
          >
            <p className="text-[10px] text-slate-500">{item.label}</p>
            <p className={cn("mt-1 text-lg font-semibold tabular-nums", item.tone)}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
        {/* LEFT PANEL - External broker confirmation */}
        <section className="flex min-w-0 flex-col rounded-lg border border-white/[0.08] bg-ink-900 shadow-card">
          <div className="flex min-h-[76px] items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                External trade record
              </p>
              <h2 className="mt-0.5 text-[13px] font-semibold text-slate-100">
                Broker confirmation
              </h2>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Upload the confirmation received from the counterparty
              </p>
            </div>
            <Badge variant={externalBadgeVariant}>{externalStatus}</Badge>
          </div>
          <div className="flex flex-1 flex-col p-4">
            {!externalFile ? (
              <>
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (canProcess && !processing) setExternalDragging(true);
                  }}
                  onDragLeave={() => setExternalDragging(false)}
                  onDrop={onExternalDrop}
                  onClick={() => canProcess && !processing && externalInputRef.current?.click()}
                  className={cn(
                    "flex h-[172px] flex-col items-center justify-center rounded-lg border border-dashed px-6 py-5 text-center transition",
                    canProcess && !processing
                      ? "cursor-pointer"
                      : "cursor-not-allowed opacity-60",
                    externalDragging
                      ? "border-slate-300/60 bg-white/[0.06]"
                      : "border-white/[0.12] bg-white/[0.015] hover:border-white/25 hover:bg-white/[0.035]",
                  )}
                >
                  <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-slate-300">
                    <CloudUpload className="h-4 w-4" />
                  </span>
                  <p className="text-xs font-medium text-slate-200">
                    Drop a broker confirmation here
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    PDF, XLSX/XLS, CSV, EML, MSG, TXT/SWIFT or image · max {maxUploadMb} MB
                  </p>
                  <span className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] text-slate-300">
                    Browse files <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
                <p className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-slate-500">
                  <ScanLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
                  External confirmations are extracted and matched when you run Process & Reconcile.
                </p>
              </>
            ) : (
              <div className="flex flex-1 flex-col">
                <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-ink-950 text-slate-300">
                      {(() => {
                        const Icon = docIcon(externalFormat ?? "PDF");
                        return <Icon className="h-5 w-5" />;
                      })()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-slate-100">
                        {externalFile.name}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {externalFormat ?? "Unknown"} · {formatFileSize(externalFile.size)} ·{" "}
                        {result ? "Processed" : processing ? "Processing" : "Ready for reconciliation"}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <FormatBadge format={externalFormat ?? "TXT"} />
                        {result && resultView ? (
                          <MatchStatusBadge status={resultView.status} />
                        ) : (
                          <Badge variant={processing ? "warning" : "neutral"}>
                            {processing ? "Processing" : "Queued"}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={processing || !canProcess}
                      onClick={() => externalInputRef.current?.click()}
                    >
                      <RefreshCw className="h-3 w-3" /> Replace file
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={processing}
                      onClick={() => {
                        setExternalFile(null);
                        setExternalDragging(false);
                        clearResult();
                      }}
                    >
                      <Trash2 className="h-3 w-3" /> Remove
                    </Button>
                  </div>
                </div>

                {result && externalView ? (
                  <FieldGrid
                    title="Extracted external fields"
                    fields={externalView.fields}
                    showConfidence
                  />
                ) : (
                  <p className="mt-4 flex items-start gap-2 text-[10px] leading-relaxed text-slate-500">
                    <ScanLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
                    The file is validated, extracted and normalised only when you run
                    Process & Reconcile. Replace or remove it before processing if
                    needed.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANEL - Internal trade record */}
        <section className="flex min-w-0 flex-col rounded-lg border border-white/[0.08] bg-ink-900 shadow-card">
          <div className="flex min-h-[76px] items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                Internal trade record
              </p>
              <h2 className="mt-0.5 text-[13px] font-semibold text-slate-100">
                Book of record
              </h2>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Upload the internal record or select an existing trade
              </p>
            </div>
            <Badge variant={internalBadgeVariant}>{internalStatus}</Badge>
          </div>
          <div className="flex flex-1 flex-col p-4">
            {internalMode === "existing" ? (
              <div className="flex flex-1 flex-col">
                <Label htmlFor="internal-trade-select">Internal trade record</Label>
                <Select
                  id="internal-trade-select"
                  value={selectedTradeId}
                  disabled={processing || !canProcess}
                  onChange={(event) => {
                    clearResult();
                    setSelectedTradeId(event.target.value);
                  }}
                >
                  <option value="">Choose an unmatched internal trade…</option>
                  {availableTrades.map((trade) => (
                    <option key={trade.id} value={trade.id}>
                      {trade.trade_reference} · {trade.instrument_name} ·{" "}
                      {trade.counterparty.name} · {trade.status}
                    </option>
                  ))}
                </Select>

                {availableTrades.length === 0 ? (
                  <p className="mt-2 rounded-md border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[10px] leading-relaxed text-slate-500">
                    Every internal trade already has a match result. Upload an internal
                    trade record instead.
                  </p>
                ) : null}

                {selectedTrade && !result ? (
                  <>
                    <FieldGrid
                      title="Retrieved internal trade fields"
                      fields={tradeFields(selectedTrade)}
                    />
                    <div className="mt-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={processing}
                        onClick={() => {
                          clearResult();
                          setSelectedTradeId("");
                        }}
                      >
                        <Trash2 className="h-3 w-3" /> Remove selection
                      </Button>
                    </div>
                  </>
                ) : null}

                {result ? (
                  <>
                    <FieldGrid
                      title="Retrieved internal trade fields"
                      fields={result.internalFields}
                    />
                    <p className="mt-3 text-[10px] text-slate-500">
                      Reconciled against internal trade{" "}
                      <Link
                        to={`/trades/${result.internalTradeId}`}
                        className="font-mono text-slate-300 transition hover:text-white"
                      >
                        {result.internalTradeLabel}
                      </Link>
                    </p>
                  </>
                ) : null}

                {!selectedTrade && !result ? (
                  <p className="mt-4 flex items-start gap-2 text-[10px] leading-relaxed text-slate-500">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
                    Only internal trades without an existing match result are listed.
                    The selected record can be changed or removed before processing.
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-1 flex-col">
                {!internalFile ? (
                  <>
                    <div
                      onDragOver={(event) => {
                        event.preventDefault();
                        if (canProcess && !processing) setInternalDragging(true);
                      }}
                      onDragLeave={() => setInternalDragging(false)}
                      onDrop={onInternalDrop}
                      onClick={() =>
                        canProcess && !processing && internalInputRef.current?.click()
                      }
                      className={cn(
                        "flex h-[172px] flex-col items-center justify-center rounded-lg border border-dashed px-6 py-5 text-center transition",
                        canProcess && !processing
                          ? "cursor-pointer"
                          : "cursor-not-allowed opacity-60",
                        internalDragging
                          ? "border-slate-300/60 bg-white/[0.06]"
                          : "border-white/[0.12] bg-white/[0.015] hover:border-white/25 hover:bg-white/[0.035]",
                      )}
                    >
                      <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-slate-300">
                        <CloudUpload className="h-4 w-4" />
                      </span>
                      <p className="text-xs font-medium text-slate-200">
                        Drop an internal trade record here
                      </p>
                      <p className="mt-1 text-[10px] text-slate-500">
                        PDF, XLSX/XLS, CSV, EML, MSG, TXT/SWIFT or image · max {maxUploadMb} MB
                      </p>
                      <span className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] text-slate-300">
                        Browse files <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                    <p className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-slate-500">
                      <ScanLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
                      Internal records are created and reconciled when you run Process & Reconcile.
                    </p>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col">
                    <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-ink-950 text-slate-300">
                          {(() => {
                            const Icon = docIcon(internalFormat ?? "PDF");
                            return <Icon className="h-5 w-5" />;
                          })()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-slate-100">
                            {internalFile.name}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            {internalFormat ?? "Unknown"} · {formatFileSize(internalFile.size)} ·{" "}
                            {result
                              ? "Processed"
                              : processing
                                ? "Processing"
                                : "Ready for extraction"}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <FormatBadge format={internalFormat ?? "TXT"} />
                            {result ? (
                              <Badge variant="success">
                                <CheckCircle2 className="h-3 w-3" /> Internal trade created
                              </Badge>
                            ) : (
                              <Badge variant={processing ? "warning" : "neutral"}>
                                {processing ? "Processing" : "Queued"}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={processing || !canProcess}
                          onClick={() => internalInputRef.current?.click()}
                        >
                          <RefreshCw className="h-3 w-3" /> Replace file
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={processing}
                          onClick={() => {
                            setInternalFile(null);
                            setInternalDragging(false);
                            clearResult();
                          }}
                        >
                          <Trash2 className="h-3 w-3" /> Remove
                        </Button>
                      </div>
                    </div>

                    {result ? (
                      <>
                        <FieldGrid
                          title="Extracted internal fields"
                          fields={result.internalFields}
                        />
                        <p className="mt-3 text-[10px] text-slate-500">
                          Internal trade{" "}
                          <Link
                            to={`/trades/${result.internalTradeId}`}
                            className="font-mono text-slate-300 transition hover:text-white"
                          >
                            {result.internalTradeLabel}
                          </Link>{" "}
                          was created from this record and reconciled against the broker
                          confirmation.
                        </p>
                      </>
                    ) : (
                      <p className="mt-4 flex items-start gap-2 text-[10px] leading-relaxed text-slate-500">
                        <ScanLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
                        The internal record is extracted into a trade and matched with the
                        external confirmation only when you run Process & Reconcile.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-white/[0.07] bg-ink-950/60 p-1">
              {(
                [
                  { value: "upload", label: "Upload record" },
                  { value: "existing", label: "Select existing trade" },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  disabled={processing || !canProcess}
                  onClick={() => {
                    if (processing) return;
                    if (item.value !== internalMode) {
                      setInternalMode(item.value);
                      clearResult();
                    }
                  }}
                  className={cn(
                    "h-7 rounded-md text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-60",
                    internalMode === item.value
                      ? "bg-white/10 text-white"
                      : "text-slate-500 hover:text-slate-300",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Single joint processing action */}
      <div className="mt-4 rounded-lg border border-white/[0.08] bg-ink-900 p-4 shadow-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-100">
              Joint validation, extraction and matching
            </p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
              Both records are processed together. Field-level discrepancies route to
              Exceptions, matched trades to Confirmations, and every action is written to
              Audit Logs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {externalFile || internalFile || selectedTradeId || result ? (
              <Button
                variant="ghost"
                size="md"
                disabled={processing}
                onClick={resetAll}
              >
                <X className="h-3.5 w-3.5" /> Clear
              </Button>
            ) : null}
            <Button
              variant="primary"
              size="lg"
              loading={processing}
              disabled={!canSubmit}
              title={
                !canProcess
                  ? "Reviewer role required"
                  : result
                    ? "Clear or replace a record to reconcile again"
                    : undefined
              }
              onClick={() => void processAndReconcile()}
            >
              <GitCompareArrows className="h-4 w-4" /> Process & Reconcile
            </Button>
          </div>
        </div>

        {!canProcess ? (
          <p className="mt-3 rounded-md border border-caution-500/25 bg-caution-500/[0.06] px-3 py-2 text-[10px] text-caution-300">
            Your role is read-only. An analyst, operations manager or administrator can
            upload records and run reconciliation.
          </p>
        ) : null}

        {processing ? (
          <div className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.05] text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-100">
                  Processing {externalFile?.name}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {PIPELINE_STEPS[stageIndex]} · backend extraction and matching
                </p>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-slate-300">
                {Math.round(progress)}%
              </span>
            </div>
            <Progress value={progress} className="mt-3" />
          </div>
        ) : null}
      </div>

      {result && resultView ? (
        <section className="mt-4 overflow-hidden rounded-lg border border-white/[0.08] bg-ink-900 shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                Reconciliation result
              </p>
              <h2 className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-slate-100">
                {result.document.file_name}
                <span className="text-slate-600">vs</span>
                <span className="font-mono text-slate-300">
                  {result.internalTradeLabel}
                </span>
              </h2>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {result.createdInternal
                  ? "Internal trade created from the uploaded record · "
                  : ""}
                Category: {resultView.category}
              </p>
            </div>
            <MatchStatusBadge status={resultView.status} />
          </div>

          <div className="grid grid-cols-2 gap-px bg-white/[0.06] lg:grid-cols-4">
            <div className="bg-ink-900 px-4 py-3.5 sm:px-5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Match confidence
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
                {formatPercent(resultView.confidence, 1)}
              </p>
              <Progress
                value={resultView.confidence}
                className="mt-2"
                indicatorClassName={
                  resultView.status === "matched"
                    ? "bg-positive-500"
                    : "bg-caution-500"
                }
              />
            </div>
            <div className="bg-ink-900 px-4 py-3.5 sm:px-5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Matched fields
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-positive-400">
                {matchedCount}
              </p>
              <p className="mt-1.5 text-[10px] text-slate-500">
                of {resultView.fields.length} compared fields
              </p>
            </div>
            <div className="bg-ink-900 px-4 py-3.5 sm:px-5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Mismatched fields
              </p>
              <p
                className={cn(
                  "mt-1 text-2xl font-semibold tabular-nums",
                  mismatchCount > 0 ? "text-critical-400" : "text-slate-200",
                )}
              >
                {mismatchCount}
              </p>
              <p className="mt-1.5 text-[10px] text-slate-500">
                {resultView.discrepancies.length} discrepanc
                {resultView.discrepancies.length === 1 ? "y" : "ies"} detected
              </p>
            </div>
            <div className="bg-ink-900 px-4 py-3.5 sm:px-5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Missing fields
              </p>
              <p
                className={cn(
                  "mt-1 text-2xl font-semibold tabular-nums",
                  missingCount > 0 ? "text-caution-400" : "text-slate-200",
                )}
              >
                {missingCount}
              </p>
              <p className="mt-1.5 text-[10px] text-slate-500">
                Required values not extracted
              </p>
            </div>
          </div>

          <div
            className={cn(
              "mx-4 mt-4 flex flex-col gap-3 rounded-lg border px-3.5 py-3 sm:mx-5 sm:flex-row sm:items-center sm:justify-between",
              resultView.status === "matched"
                ? "border-positive-500/20 bg-positive-500/[0.04]"
                : "border-critical-500/25 bg-critical-500/[0.05]",
            )}
          >
            <div className="flex items-start gap-3">
              {resultView.status === "matched" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-critical-400" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-100">
                  Recommended next action:{" "}
                  {resultView.status === "matched"
                    ? "Continue to confirmation"
                    : "Review and resolve exception"}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {resultView.status === "matched"
                    ? resultView.category === "Exact Match"
                      ? "All compared fields align with the internal trade. Proceed to confirmation approval."
                      : "All compared fields are within configured tolerances. Review the comparison and proceed to confirmation approval."
                    : "Field discrepancies were detected between the confirmation and the internal trade. Review the exception, verify the source records and resolve or escalate it."}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {resultView.status === "matched" ? (
                <>
                  <Link
                    to={
                      result.internalTradeId
                        ? `/trades/${result.internalTradeId}`
                        : "/trades"
                    }
                    className={buttonStyles("primary", "md")}
                  >
                    View matched trade <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link to="/confirmations" className={buttonStyles("secondary", "md")}>
                    Confirmations
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to={
                      result.exceptionId
                        ? `/exceptions/${result.exceptionId}`
                        : "/exceptions"
                    }
                    className={buttonStyles("primary", "md")}
                  >
                    Review exception <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to={
                      result.internalTradeId
                        ? `/trades/${result.internalTradeId}`
                        : "/trades"
                    }
                    className={buttonStyles("secondary", "md")}
                  >
                    View trade
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
              <div>
                <h3 className="text-[12px] font-semibold text-slate-100">
                  Field-level comparison
                </h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Internal book values versus external broker confirmation values
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[9px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-positive-400" /> Matched
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-caution-400" /> Tolerance / missing
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-critical-400" /> Mismatch
                </span>
              </div>
            </div>
            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full min-w-[760px] text-left">
                <thead>
                  <tr className="border-y border-white/[0.06] bg-white/[0.02] text-[9px] uppercase tracking-[0.1em] text-slate-600">
                    <th className="px-4 py-2.5 font-semibold sm:px-5">Field</th>
                    <th className="px-4 py-2.5 font-semibold">Internal record</th>
                    <th className="px-4 py-2.5 font-semibold">External confirmation</th>
                    <th className="px-4 py-2.5 font-semibold">Difference</th>
                    <th className="px-4 py-2.5 text-right font-semibold sm:px-5">
                      Result
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {resultView.fields.map((field) => (
                    <tr
                      key={field.field}
                      className={cn(
                        "border-b border-white/[0.04]",
                        field.status === "mismatch" && "bg-critical-500/[0.04]",
                        field.status === "missing" && "bg-caution-500/[0.03]",
                      )}
                    >
                      <td className="px-4 py-2.5 text-[11px] font-medium text-slate-300 sm:px-5">
                        {field.field}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-300">
                        {field.internal}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-2.5 font-mono text-[11px] tabular-nums",
                          field.status === "match" || field.status === "partial"
                            ? "text-slate-300"
                            : "text-critical-300",
                        )}
                      >
                        {field.broker}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[10px] tabular-nums text-slate-500">
                        {field.difference ?? "-"}
                      </td>
                      <td className="px-4 py-2.5 text-right sm:px-5">
                        <FieldStatusBadge status={field.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 sm:px-5">
            <p className="text-[10px] text-slate-500">
              Result persisted by the matching engine · confidence{" "}
              {formatPercent(resultView.confidence, 1)}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[10px]">
              <Link
                to="/trades"
                className="inline-flex items-center gap-1 text-slate-400 transition hover:text-white"
              >
                Trade Matching <ArrowRight className="h-3 w-3" />
              </Link>
              <Link
                to="/exceptions"
                className="inline-flex items-center gap-1 text-slate-400 transition hover:text-white"
              >
                Exceptions <ArrowRight className="h-3 w-3" />
              </Link>
              <Link
                to="/audit"
                className="inline-flex items-center gap-1 text-slate-400 transition hover:text-white"
              >
                Audit Logs <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-semibold text-slate-100">
            Document register
          </h2>
          <p className="mt-0.5 text-[10px] text-slate-500">
            All broker confirmations and uploaded records persisted in the backend
          </p>
        </div>
        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "all", label: "All documents", count: documents.length },
            {
              value: "broker",
              label: "Matched confirmations",
              count: documents.filter((item) => item.source === "broker").length,
            },
            {
              value: "uploads",
              label: "Manual uploads",
              count: documents.filter((item) => item.source === "upload").length,
            },
          ]}
        />
      </div>

      <div className="my-3 grid grid-cols-1 gap-2.5 rounded-lg border border-white/[0.07] bg-ink-900 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Label htmlFor="doc-search">Search documents</Label>
          <FileSearch className="pointer-events-none absolute bottom-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
          <Input
            id="doc-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="File name, counterparty, trade ID…"
            className="pl-9"
          />
        </div>
        <div>
          <Label htmlFor="doc-format">Format</Label>
          <Select
            id="doc-format"
            value={formatFilter}
            onChange={(event) => setFormatFilter(event.target.value)}
          >
            <option value="all">All formats</option>
            {(
              ["PDF", "XLSX", "CSV", "EML", "MSG", "SWIFT", "TXT", "IMAGE"] as DocumentFormat[]
            ).map((format) => (
              <option key={format} value={format}>
                {format}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="doc-status">Status</Label>
          <Select
            id="doc-status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="processed">Processed</option>
            <option value="uploaded">Uploaded</option>
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-white/[0.07] bg-ink-900 shadow-card">
        <DataTable
          columns={columns}
          data={filtered}
          pageSize={10}
          initialSort={[{ id: "received", desc: true }]}
          onRowClick={(row) => setSelected(row)}
          getRowId={(row) => row.id}
          emptyMessage="No documents match the current search and filters."
        />
      </div>

      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.fileName ?? "Document preview"}
        description={
          selected
            ? `${selected.category} · received ${formatDateTime(selected.receivedAt)}`
            : undefined
        }
        size="lg"
        footer={
          <>
            {selected && canProcess ? (
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  const target = selected;
                  setSelected(null);
                  setDeleteTarget(target);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete document
              </Button>
            ) : null}
            <Button variant="ghost" size="md" onClick={() => setSelected(null)}>
              Close
            </Button>
            {selected?.status === "failed" ? (
              <Button
                variant="secondary"
                size="md"
                disabled={!canProcess}
                onClick={() => selected && void reprocess(selected)}
              >
                Reprocess
              </Button>
            ) : null}
            {selected?.linkedTradeId ? (
              <Link
                to={`/trades/${selected.linkedTradeId}`}
                className={buttonStyles("secondary", "md")}
              >
                View linked trade <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Link to="/trades" className={buttonStyles("secondary", "md")}>
                Matching workspace <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </>
        }
      >
        {selected ? <DocumentPreview document={selected} /> : null}
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deletingDoc) setDeleteTarget(null);
        }}
        title="Delete ingested document"
        description="Remove this document and its extracted/match records from the workspace."
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              disabled={deletingDoc}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={deletingDoc}
              disabled={!canProcess}
              onClick={() => void confirmDeleteDocument()}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete document
            </Button>
          </>
        }
      >
        {deleteTarget ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-lg border border-critical-500/25 bg-critical-500/[0.06] px-3.5 py-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-critical-400" />
              <div className="min-w-0 text-[11px] leading-relaxed text-slate-300">
                <p className="font-medium text-critical-300">
                  Confirm deletion of {deleteTarget.fileName}
                </p>
                <p className="mt-1 text-slate-400">
                  Extracted records, linked match results, open exceptions and
                  confirmations produced from this document will be removed, and a
                  deletion event will be recorded in the audit trail.
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-white/[0.02]">
              {[
                { label: "File name", value: deleteTarget.fileName },
                { label: "Format", value: deleteTarget.format },
                { label: "Category", value: deleteTarget.category },
                { label: "Status", value: statusLabel(deleteTarget.status) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-4 border-b border-white/[0.05] px-3.5 py-2 last:border-b-0"
                >
                  <span className="text-[10px] text-slate-500">{item.label}</span>
                  <span className="text-right text-[11px] text-slate-200">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function FieldGrid({
  title,
  fields,
  showConfidence = false,
}: {
  title: string;
  fields: { label: string; value: string; confidence?: number }[];
  showConfidence?: boolean;
}) {
  if (fields.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-600">
        {title}
      </p>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {fields.map((field) => (
          <div
            key={field.label}
            className="rounded-md border border-white/[0.05] bg-white/[0.015] px-2.5 py-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[9px] uppercase tracking-wider text-slate-600">
                {field.label}
              </span>
              {showConfidence && typeof field.confidence === "number" ? (
                <span
                  className={cn(
                    "font-mono text-[9px]",
                    field.value === "Not extracted" || field.confidence === 0
                      ? "text-critical-400"
                      : field.confidence >= 90
                        ? "text-positive-400"
                        : "text-caution-400",
                  )}
                >
                  {field.value === "Not extracted" || field.confidence === 0
                    ? "missing"
                    : `${Math.round(field.confidence)}%`}
                </span>
              ) : null}
            </div>
            <p
              className="mt-0.5 truncate font-mono text-[10px] text-slate-200"
              title={field.value}
            >
              {field.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DocumentPreview({ document }: { document: DocumentRow }) {
  const fields = document.extractedRecords[0]?.fields ?? [];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[10px] sm:grid-cols-4">
        <div>
          <p className="text-slate-600">Format</p>
          <p className="mt-0.5 font-medium text-slate-300">{document.format}</p>
        </div>
        <div>
          <p className="text-slate-600">Size</p>
          <p className="mt-0.5 font-medium text-slate-300">{document.sizeKb} KB</p>
        </div>
        <div>
          <p className="text-slate-600">Extraction</p>
          <p className="mt-0.5 font-medium text-slate-300">
            {document.confidence}% confidence
          </p>
        </div>
        <div>
          <p className="text-slate-600">Status</p>
          <p className="mt-0.5 font-medium capitalize text-slate-300">
            {document.status}
          </p>
        </div>
      </div>

      {document.errorMessage ? (
        <div className="rounded-lg border border-critical-500/20 bg-critical-500/[0.05] px-3 py-2.5 text-[11px] text-critical-300">
          {document.errorMessage}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-neutral-100 text-slate-800 shadow-inner">
        <div className="flex items-start justify-between border-b border-slate-300/70 px-5 py-3">
          <div>
            <p className="text-[8px] font-semibold uppercase tracking-[0.2em] text-slate-500">
              Broker confirmation
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-800">
              {document.counterparty}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[9px] text-slate-500">
              {document.confirmationRef ?? document.id}
            </p>
            <p className="mt-0.5 text-[8px] text-slate-500">
              {formatShortDate(document.receivedAt)}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 px-5 py-4 sm:grid-cols-3">
          {(fields.length > 0
            ? fields
            : [
                { label: "File name", value: document.fileName, confidence: 100 },
                { label: "Format", value: document.format, confidence: 100 },
                { label: "Status", value: document.status, confidence: 100 },
              ]
          ).map((field) => (
            <div key={field.label}>
              <p className="text-[7px] uppercase tracking-wider text-slate-500">
                {field.label}
              </p>
              <p className="mt-0.5 font-mono text-[9px] font-medium text-slate-800">
                {field.value || "Not extracted"}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-slate-300/70 px-5 py-2">
          <p className="text-[7px] text-slate-500">
            Extracted by TradeSync backend
          </p>
          <p className="text-[7px] text-slate-500">
            {document.confidence}% confidence
          </p>
        </div>
      </div>

      {fields.length > 0 ? (
        <div>
          <p className="mb-2 text-[10px] font-medium text-slate-400">
            Extraction confidence by field
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {fields.slice(0, 10).map((field) => (
              <div
                key={field.label}
                className="flex items-center justify-between rounded-md border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5"
              >
                <span className="text-[10px] text-slate-500">{field.label}</span>
                <span
                  className={cn(
                    "font-mono text-[9px]",
                    field.confidence === 0
                      ? "text-critical-400"
                      : field.confidence >= 90
                        ? "text-positive-400"
                        : "text-caution-400",
                  )}
                >
                  {field.confidence === 0 ? "missing" : `${Math.round(field.confidence)}%`}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[10px] text-slate-500">
          No extracted fields are available for this document yet.
        </p>
      )}
    </div>
  );
}
