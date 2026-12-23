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
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FileCode2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  ScanLine,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { DocumentFormat, DocumentSourceType } from "@/types";
import { useApp } from "@/store/AppStore";
import { getDocumentRows, type DocumentRow } from "@/lib/selectors";
import { requestDocumentDeletion } from "@/lib/api";
import {
  cn,
  formatDateTime,
  formatShortDate,
  timeAgo,
} from "@/lib/utils";
import { PageHeader } from "@/components/common/PageHeader";
import { Button, buttonStyles } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { ConfidencePill, FormatBadge } from "@/components/common/badges";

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
  "Document received",
  "Document classified",
  "Text / OCR extraction",
  "Trade fields identified",
  "Validation completed",
  "Matching initiated",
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
  if (status === "processing" || status === "uploaded") return "accent";
  return "danger";
}

function statusLabel(status: DocumentRow["status"]): string {
  if (status === "uploaded") return "Uploaded";
  if (status === "processing") return "Processing";
  if (status === "processed") return "Processed";
  return "Failed";
}

export function DocumentIntelligencePage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const role = state.currentUser?.role;
  const canProcess = role === "admin" || role === "ops_manager" || role === "analyst";

  const documents = useMemo(() => getDocumentRows(state), [state]);
  const [tab, setTab] = useState<"all" | "uploads" | "broker">("all");
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | DocumentSourceType>("all");
  const [documentSource, setDocumentSource] = useState<DocumentSourceType>("external");
  const [selected, setSelected] = useState<DocumentRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRow | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [result, setResult] = useState<{
    fileName: string;
    confidence: number;
    fields: number;
    matchResults: number;
    exceptions: number;
  } | null>(null);
  const progressTimer = useRef<number | null>(null);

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
      if (sourceFilter !== "all" && document.document.source_type !== sourceFilter) return false;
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
  }, [documents, formatFilter, query, sourceFilter, statusFilter, tab]);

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

  const validateAndSelect = useCallback(
    (file: File) => {
      const format = formatFromFile(file);
      if (!format) {
        toast({
          title: "Unsupported file format",
          description:
            "Use PDF, XLSX/XLS, CSV, EML, MSG, TXT, SWIFT or image files.",
          type: "error",
        });
        return;
      }
      const maxMb = state.serverSettings?.max_upload_size_mb ?? MAX_SIZE_MB;
      if (file.size > maxMb * 1024 * 1024) {
        toast({
          title: "File too large",
          description: `The maximum supported document size is ${maxMb} MB.`,
          type: "error",
        });
        return;
      }
      if (progressTimer.current) {
        window.clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      setResult(null);
      setProgress(0);
      setStageIndex(0);
      setSelectedFile(file);
    },
    [(state.serverSettings?.max_upload_size_mb ?? MAX_SIZE_MB), toast],
  );

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) validateAndSelect(file);
  };

  const startProcessing = async () => {
    if (!selectedFile || processing) return;
    setProcessing(true);
    setProgress(8);
    setStageIndex(0);
    setResult(null);

    progressTimer.current = window.setInterval(() => {
      setProgress((current) => {
        const next = current >= 92 ? current : current + Math.max(1, (92 - current) / 10);
        setStageIndex(Math.min(4, Math.floor((next / 100) * PIPELINE_STEPS.length)));
        return next;
      });
    }, 220);

    try {
      const format = formatFromFile(selectedFile);
      const response = await actions.uploadAndProcessDocument(
        selectedFile,
        format ? categoryForFormat(format) : undefined,
        documentSource,
      );
      if (progressTimer.current) {
        window.clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      const fields = response.extractions[0]
        ? Object.keys(response.extractions[0].raw_fields ?? {}).length ||
          response.extractions[0].missing_fields.length +
            Object.keys(response.extractions[0].field_confidences ?? {}).length
        : 0;
      const confidence = Math.round(
        Number(response.document.extraction_confidence ?? 0),
      );
      setProgress(100);
      setStageIndex(5);
      setResult({
        fileName: response.document.file_name,
        confidence,
        fields: Math.max(fields, response.extractions.length),
        matchResults: response.match_results.length,
        exceptions: response.exception_ids.length,
      });
      toast({
        title: "Document processed",
        description: `${response.document.file_name} was ingested, extracted and matched by the backend.`,
        type: "success",
      });
    } catch (error) {
      if (progressTimer.current) {
        window.clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      setProgress(0);
      setStageIndex(0);
      toast({
        title: "Processing failed",
        description:
          error instanceof Error
            ? error.message
            : "The document could not be processed.",
        type: "error",
      });
    } finally {
      setProcessing(false);
    }
  };

  const resetUpload = () => {
    if (processing) return;
    setSelectedFile(null);
    setResult(null);
    setProgress(0);
    setStageIndex(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const submitDeletionRequest = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await requestDocumentDeletion(
        deleteTarget.document.id,
        deleteReason.trim() || undefined,
      );
      toast({
        title: "Deletion request submitted",
        description: `${deleteTarget.fileName} will be removed once an administrator approves the request.`,
        type: "success",
      });
      setDeleteTarget(null);
      setDeleteReason("");
      setSelected(null);
    } catch (error) {
      toast({
        title: "Could not request deletion",
        description:
          error instanceof Error ? error.message : "Unable to submit deletion request.",
        type: "error",
      });
    } finally {
      setDeleteBusy(false);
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
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[11px] text-slate-300">{row.original.category}</p>
              <Badge
                variant={
                  row.original.document.source_type === "internal"
                    ? "neutral"
                    : "accent"
                }
                className="text-[8px] uppercase"
              >
                {row.original.document.source_type}
              </Badge>
            </div>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {row.original.document.source_type === "internal"
                ? "Internal source · matching skipped"
                : row.original.source === "broker"
                  ? "Matched confirmation"
                  : "Manual upload"}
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
              className="font-mono text-[10px] text-accent-300 transition hover:text-accent-200"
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
        id: "preview",
        header: "",
        enableSorting: false,
        cell: () => (
          <ChevronRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-slate-300" />
        ),
      },
    ],
    [state.trades],
  );

  const activePipeline = PIPELINE_STEPS.map((label, index) => {
    if (result) return { label, status: "complete" as const };
    if (!processing && !selectedFile)
      return { label, status: index === 0 ? ("active" as const) : ("pending" as const) };
    if (!processing) return { label, status: "pending" as const };
    if (index < stageIndex) return { label, status: "complete" as const };
    if (index === stageIndex) return { label, status: "active" as const };
    return { label, status: "pending" as const };
  });

  const maxUploadMb = state.serverSettings?.max_upload_size_mb ?? MAX_SIZE_MB;

  return (
    <div>
      <PageHeader
        eyebrow="Document intake"
        title="Document intelligence"
        description="Ingest broker confirmations, spreadsheets, emails and SWIFT messages. Files are uploaded to the TradeSync backend for extraction and deterministic matching."
        actions={
          <>
            <Link to="/trades" className={buttonStyles("secondary", "md")}>
              <FileSearch className="h-3.5 w-3.5" /> Matching workspace
            </Link>
            <Button
              variant="primary"
              size="md"
              disabled={!canProcess}
              title={canProcess ? "Upload a document" : "Reviewer role required"}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" /> Upload document
            </Button>
          </>
        }
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.xlsx,.xls,.csv,.eml,.msg,.txt,.swift,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) validateAndSelect(file);
        }}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
            className="rounded-lg border border-white/[0.06] bg-ink-900/50 px-4 py-3"
          >
            <p className="text-[10px] text-slate-500">{item.label}</p>
            <p className={cn("mt-1 text-lg font-semibold tabular-nums", item.tone)}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-xl border border-white/[0.06] bg-ink-900/70 p-4 shadow-card xl:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-slate-100">
                Upload a trade document
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Choose whether the file is an internal trade record or an
                external broker confirmation. External confirmations are
                automatically matched after extraction.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!canProcess ? <Badge variant="warning" className="text-[9px]">Read-only role</Badge> : null}
              <Badge variant="outline" className="text-[9px]">Max {maxUploadMb} MB</Badge>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Document type
            </span>
            {(["external", "internal"] as DocumentSourceType[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setDocumentSource(item)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[10px] font-medium transition",
                  documentSource === item
                    ? "border-accent-500/40 bg-accent-500/15 text-accent-200"
                    : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200",
                )}
              >
                {item === "external"
                  ? "External broker confirmation (match)"
                  : "Internal trade document (no auto-match)"}
              </button>
            ))}
          </div>

          {!selectedFile && !result ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => canProcess && fileInputRef.current?.click()}
              className={cn(
                "flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition",
                canProcess ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                dragging
                  ? "border-accent-400/60 bg-accent-500/[0.07]"
                  : "border-white/[0.12] bg-white/[0.015] hover:border-accent-500/40 hover:bg-accent-500/[0.03]",
              )}
            >
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                <CloudUpload className="h-5 w-5" />
              </span>
              <p className="text-xs font-medium text-slate-200">
                Drop a broker confirmation here
              </p>
              <p className="mt-1 text-[10px] text-slate-500">
                PDF, XLSX/XLS, CSV, EML, MSG, TXT/SWIFT or image · single file
              </p>
              <span className="mt-3 inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] text-slate-300">
                Browse files <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          ) : null}

          {selectedFile && !processing && !result ? (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-ink-950 text-slate-300">
                  {(() => {
                    const Icon = docIcon(formatFromFile(selectedFile) ?? "PDF");
                    return <Icon className="h-5 w-5" />;
                  })()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-100">
                    {selectedFile.name}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {(selectedFile.size / 1024).toFixed(0)} KB ·{" "}
                    {formatFromFile(selectedFile)} · {documentSource} · ready to upload
                  </p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" /> Accepted
                    </Badge>
                    <Badge variant={documentSource === "internal" ? "neutral" : "accent"}>
                      {documentSource === "internal" ? "Internal" : "External"}
                    </Badge>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={resetUpload}
                  aria-label="Remove selected file"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <p className="text-[10px] text-slate-500">
                  Uploads are processed by the backend ingestion, extraction and
                  matching services.
                </p>
                <Button variant="primary" size="md" disabled={!canProcess} onClick={() => void startProcessing()}>
                  <BrainCircuit className="h-3.5 w-3.5" /> Process document
                </Button>
              </div>
            </div>
          ) : null}

          {processing ? (
            <div className="rounded-xl border border-accent-500/20 bg-accent-500/[0.03] p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent-500/25 bg-accent-500/10 text-accent-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-100">
                    Processing {selectedFile?.name}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {PIPELINE_STEPS[stageIndex]} · backend extraction and matching
                  </p>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-accent-300">
                  {Math.round(progress)}%
                </span>
              </div>
              <Progress
                value={progress}
                className="mt-3"
                indicatorClassName="bg-gradient-to-r from-accent-500 to-accent-300"
              />
            </div>
          ) : null}

          {result ? (
            <div className="rounded-xl border border-positive-500/20 bg-positive-500/[0.03] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-positive-500/25 bg-positive-500/10 text-positive-400">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-100">
                    {result.fileName} processed successfully
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {result.fields} extracted record(s) · {result.matchResults} match result(s) · {result.exceptions} exception(s)
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={resetUpload}>
                  Process another
                </Button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06] sm:grid-cols-4">
                {[
                  ["Extraction confidence", `${result.confidence}%`],
                  ["Match results", String(result.matchResults)],
                  ["Exceptions created", String(result.exceptions)],
                  ["Status", "Processed"],
                ].map(([label, value]) => (
                  <div key={label} className="bg-ink-900 px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-600">
                      {label}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-200">
                      {value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-[10px] text-slate-500">
                  The document and extracted records are now available in the register below.
                </p>
                <Link to="/trades" className={buttonStyles("secondary", "sm")}>
                  Open matching <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ) : null}

          {!selectedFile && !result ? (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "PDF confirmation", icon: FileText, format: "PDF" },
                { label: "Excel / CSV", icon: FileSpreadsheet, format: "XLSX/CSV" },
                { label: "Email", icon: Mail, format: "EML/MSG" },
                { label: "SWIFT / text", icon: FileCode2, format: "SWIFT/TXT" },
              ].map((item) => (
                <div
                  key={item.format}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2"
                >
                  <item.icon className="h-3.5 w-3.5 text-slate-500" />
                  <div>
                    <p className="text-[10px] text-slate-300">{item.label}</p>
                    <p className="text-[8px] text-slate-600">{item.format} supported</p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-white/[0.06] bg-ink-900/70 shadow-card">
          <div className="flex items-center justify-between border-b border-white/[0.05] px-4 py-3">
            <div className="flex items-center gap-2">
              <ScanLine className="h-3.5 w-3.5 text-accent-300" />
              <h2 className="text-[13px] font-semibold text-slate-100">
                Processing pipeline
              </h2>
            </div>
            {processing ? (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-400" />
            ) : null}
          </div>
          <div className="px-4 py-4">
            {activePipeline.map((stage, index) => (
              <div key={stage.label} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded-full border text-[9px]",
                      stage.status === "complete"
                        ? "border-positive-500/30 bg-positive-500/10 text-positive-400"
                        : stage.status === "active"
                          ? "border-accent-500/40 bg-accent-500/10 text-accent-300"
                          : "border-white/[0.08] bg-white/[0.02] text-slate-600",
                    )}
                  >
                    {stage.status === "complete" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : stage.status === "active" ? (
                      processing ? <Loader2 className="h-3 w-3 animate-spin" /> : index + 1
                    ) : (
                      index + 1
                    )}
                  </span>
                  {index < activePipeline.length - 1 ? (
                    <span
                      className={cn(
                        "h-6 w-px",
                        stage.status === "complete" ? "bg-positive-500/20" : "bg-white/[0.06]",
                      )}
                    />
                  ) : null}
                </div>
                <div className="pb-3">
                  <p className={cn("text-[11px]", stage.status === "pending" ? "text-slate-500" : "text-slate-200")}>
                    {stage.label}
                  </p>
                  <p className="mt-0.5 text-[9px] text-slate-600">
                    {stage.status === "complete"
                      ? "Completed"
                      : stage.status === "active"
                        ? processing
                          ? "Running…"
                          : "Waiting for file"
                        : "Pending"}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-white/[0.05] px-4 py-3">
            <p className="flex items-center gap-1.5 text-[10px] text-slate-500">
              <ShieldCheck className="h-3 w-3 text-positive-400/70" /> Extraction
              output is validated before matching and persisted in the audit trail.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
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

      <div className="my-3 grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.06] bg-ink-900/50 p-3 sm:grid-cols-2 lg:grid-cols-4">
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
            {(["PDF", "XLSX", "CSV", "EML", "MSG", "SWIFT", "TXT", "IMAGE"] as DocumentFormat[]).map(
              (format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ),
            )}
          </Select>
        </div>
        <div>
          <Label htmlFor="doc-source">Document type</Label>
          <Select
            id="doc-source"
            value={sourceFilter}
            onChange={(event) =>
              setSourceFilter(event.target.value as "all" | DocumentSourceType)
            }
          >
            <option value="all">All document types</option>
            <option value="external">External confirmations</option>
            <option value="internal">Internal trade documents</option>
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

      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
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
            <Button variant="ghost" size="md" onClick={() => setSelected(null)}>
              Close
            </Button>
            {selected?.status === "failed" ? (
              <Button variant="secondary" size="md" disabled={!canProcess} onClick={() => selected && void reprocess(selected)}>
                Reprocess
              </Button>
            ) : null}
            {selected && canProcess ? (
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  setDeleteTarget(selected);
                  setDeleteReason("");
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Request deletion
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
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title="Request document deletion"
        description={
          deleteTarget
            ? `Ask an administrator to remove ${deleteTarget.fileName}. The document is hidden from the workspace after approval; audit history and linked evidence are preserved.`
            : ""
        }
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              disabled={deleteBusy}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={deleteBusy}
              onClick={() => void submitDeletionRequest()}
            >
              <Trash2 className="h-3.5 w-3.5" /> Submit for approval
            </Button>
          </>
        }
      >
        <label className="block text-[11px] text-slate-400">
          Reason (optional)
          <Textarea
            className="mt-1.5"
            value={deleteReason}
            onChange={(event) => setDeleteReason(event.target.value)}
            placeholder="For example: uploaded the wrong file by mistake"
            maxLength={1000}
          />
        </label>
      </Dialog>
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

      <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#f7f6f1] text-slate-800 shadow-inner">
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
                className="flex items-center justify-between rounded border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5"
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
