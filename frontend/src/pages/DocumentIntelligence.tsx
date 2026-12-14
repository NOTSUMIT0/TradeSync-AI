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
  Upload,
  X,
} from "lucide-react";
import type {
  DocumentFormat,
  ExtractedField,
  PipelineStage,
} from "@/types";
import { useApp } from "@/store/AppStore";
import {
  getDocumentRows,
  type DocumentRow,
} from "@/lib/selectors";
import {
  cn,
  formatDate,
  formatDateTime,
  formatNumber,
  formatShortDate,
  timeAgo,
} from "@/lib/utils";
import { usePageReady } from "@/lib/usePageReady";
import { PageHeader } from "@/components/common/PageHeader";
import { Button, buttonStyles } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  Badge,
  type BadgeProps,
} from "@/components/ui/badge";
import {
  ConfidencePill,
  FormatBadge,
} from "@/components/common/badges";

const MAX_SIZE = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS: Record<string, DocumentFormat> = {
  pdf: "PDF",
  xlsx: "XLSX",
  xls: "XLSX",
  csv: "CSV",
  eml: "EML",
  msg: "MSG",
  txt: "SWIFT",
};

const PIPELINE_STEPS = [
  "Document received",
  "Document classified",
  "OCR / text extraction",
  "Trade fields identified",
  "Validation completed",
  "Matching initiated",
];

const INSTRUMENTS = [
  ["Apple Inc.", "AAPL", "US0378331005", "242.18"],
  ["Microsoft Corp.", "MSFT", "US5949181045", "438.62"],
  ["NVIDIA Corp.", "NVDA", "US67066G1040", "187.44"],
  ["ASML Holding NV", "ASML", "NL0010273215", "742.50"],
  ["BP plc", "BP", "GB0007980591", "4.82"],
  ["US Treasury 4.25% 2036", "UST10Y", "US91282CLF67", "99.42"],
  ["iShares Core MSCI World", "IWDA", "IE00B4L5Y983", "112.36"],
  ["SAP SE", "SAP", "DE0007164600", "214.80"],
];

const COUNTERPARTIES = [
  "Goldman Sachs",
  "Morgan Stanley",
  "Citadel Securities",
  "Barclays Capital",
  "Deutsche Bank",
  "UBS Investment Bank",
  "Nomura Securities",
  "BNP Paribas",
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
  }
}

function mockExtraction(fileName: string, format: DocumentFormat): ExtractedField[] {
  const seed = fileName
    .split("")
    .reduce((total, character) => total + character.charCodeAt(0), 0);
  const instrument = INSTRUMENTS[seed % INSTRUMENTS.length];
  const counterparty = COUNTERPARTIES[(seed + 3) % COUNTERPARTIES.length];
  const quantity = 1200 + ((seed * 37) % 24000);
  const tradeDate = new Date();
  const settlementDate = new Date(tradeDate);
  settlementDate.setDate(settlementDate.getDate() + 2);
  const base = 87 + (seed % 10);
  const fields: [string, string, number][] = [
    ["Trade reference", `TS-2026-${4000 + (seed % 500)}`, Math.min(99, base + 3)],
    ["Instrument", instrument[0], Math.min(99, base + 2)],
    ["Ticker", instrument[1], Math.min(99, base + 1)],
    ["ISIN", instrument[2], Math.min(99, base - 2)],
    ["Counterparty", counterparty, Math.min(99, base + 1)],
    ["Quantity", formatNumber(quantity), Math.min(99, base + 4)],
    ["Price", `${instrument[3]} USD`, Math.min(99, base)],
    ["Trade date", formatDate(tradeDate.toISOString()), Math.min(99, base + 2)],
    ["Settlement date", formatDate(settlementDate.toISOString()), Math.min(99, base - 1)],
    [
      "Transaction type",
      seed % 2 === 0 ? "Buy" : "Sell",
      Math.min(99, base + 3),
    ],
    ["Currency", "USD", Math.min(99, base + 4)],
  ];
  return fields.map(([label, value, confidence]) => ({
    label,
    value,
    confidence: format === "SWIFT" ? Math.max(84, confidence - 3) : confidence,
  }));
}

function docIcon(format: DocumentFormat) {
  if (format === "XLSX" || format === "CSV") return FileSpreadsheet;
  if (format === "EML" || format === "MSG") return Mail;
  if (format === "SWIFT") return FileCode2;
  return FileText;
}

function statusVariant(status: DocumentRow["status"]): BadgeProps["variant"] {
  if (status === "processed") return "success";
  if (status === "processing") return "accent";
  return "danger";
}

export function DocumentIntelligencePage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const ready = usePageReady();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const documents = useMemo(() => getDocumentRows(state), [state]);
  const [tab, setTab] = useState<"all" | "uploads" | "broker">("all");
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<DocumentRow | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [result, setResult] = useState<{
    id: string;
    fileName: string;
    confidence: number;
    fields: ExtractedField[];
  } | null>(null);
  const completedRef = useRef(false);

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
      uploads: documents.filter((item) => item.source === "upload").length,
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
            "Use PDF, XLSX, XLS, CSV, EML, MSG or SWIFT text files for this demo.",
          type: "error",
        });
        return;
      }
      if (file.size > MAX_SIZE) {
        toast({
          title: "File too large",
          description: "The maximum supported document size is 10 MB.",
          type: "error",
        });
        return;
      }
      setResult(null);
      setProgress(0);
      setStageIndex(0);
      setSelectedFile(file);
      completedRef.current = false;
    },
    [toast],
  );

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) validateAndSelect(file);
  };

  const startProcessing = () => {
    if (!selectedFile || processing) return;
    setProcessing(true);
    setProgress(0);
    setStageIndex(0);
    completedRef.current = false;
  };

  useEffect(() => {
    if (!processing || !selectedFile) return;
    let current = 0;
    const interval = window.setInterval(() => {
      current = Math.min(100, current + 4);
      setProgress(current);
      setStageIndex(Math.min(5, Math.floor((current / 100) * 6)));
      if (current >= 100 && !completedRef.current) {
        completedRef.current = true;
        window.clearInterval(interval);
        const format = formatFromFile(selectedFile) ?? "PDF";
        const fields = mockExtraction(selectedFile.name, format);
        const confidence = Math.round(
          fields.reduce((total, field) => total + field.confidence, 0) /
            fields.length,
        );
        const pipeline: PipelineStage[] = PIPELINE_STEPS.map((label) => ({
          label,
          status: "complete",
        }));
        const id = actions.addDocument({
          fileName: selectedFile.name,
          format,
          sizeKb: Math.max(1, Math.round(selectedFile.size / 1024)),
          category: categoryForFormat(format),
          confidence,
          extractedFields: fields,
          pipeline,
        });
        setResult({
          id,
          fileName: selectedFile.name,
          confidence,
          fields,
        });
        setProcessing(false);
        toast({
          title: "Document processed",
          description: `${selectedFile.name} extracted at ${confidence}% confidence and added to the register.`,
          type: "success",
        });
      }
    }, 150);
    return () => window.clearInterval(interval);
    // Processing uses the file captured when the run started.
  }, [processing, selectedFile, actions, toast]);

  const resetUpload = () => {
    if (processing) return;
    setSelectedFile(null);
    setResult(null);
    setProgress(0);
    setStageIndex(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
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
              {row.original.source === "broker" ? "Broker inflow" : "Manual upload"}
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
            ? state.internalTrades.find(
                (item) => item.id === row.original.linkedTradeId,
              )
            : null;
          return trade ? (
            <Link
              to={`/trades/${trade.id}`}
              onClick={(event) => event.stopPropagation()}
              className="font-mono text-[10px] text-accent-300 transition hover:text-accent-200"
            >
              {trade.tradeId}
            </Link>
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
            {row.original.status}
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
    [state.internalTrades],
  );

  const activePipeline: PipelineStage[] = PIPELINE_STEPS.map((label, index) => {
    if (result) return { label, status: "complete" };
    if (!processing)
      return { label, status: index === 0 ? "active" : "pending" };
    if (index < stageIndex) return { label, status: "complete" };
    if (index === stageIndex) return { label, status: "active" };
    return { label, status: "pending" };
  });

  return (
    <div>
      <PageHeader
        eyebrow="Document intake"
        title="Document intelligence"
        description="Ingest broker confirmations, spreadsheets, emails and SWIFT messages. Extraction is simulated for this proof of concept and structured for a real OCR / NLP service."
        actions={
          <>
            <Link to="/trades" className={buttonStyles("secondary", "md")}>
              <FileSearch className="h-3.5 w-3.5" /> Matching workspace
            </Link>
            <Button
              variant="primary"
              size="md"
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
        accept=".pdf,.xlsx,.xls,.csv,.eml,.msg,.txt"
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
          { label: "Manual uploads", value: stats.uploads, tone: "text-accent-300" },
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
                Upload a confirmation
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Drag and drop a file, or browse. Files are validated locally and
                processed through a simulated extraction pipeline.
              </p>
            </div>
            <Badge variant="outline" className="text-[9px]">
              Max 10 MB
            </Badge>
          </div>

          {!selectedFile && !result ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition",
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
                PDF, XLSX, XLS, CSV, EML, MSG or SWIFT text · single file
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
                    {formatFromFile(selectedFile)} · validated locally
                  </p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" /> Accepted
                    </Badge>
                    <Badge variant="outline">Queued</Badge>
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
                  Processing simulates classification, OCR and trade field
                  extraction.
                </p>
                <Button variant="primary" size="md" onClick={startProcessing}>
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
                    {PIPELINE_STEPS[stageIndex]} · simulated ingestion
                  </p>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-accent-300">
                  {progress}%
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
                    {result.id} · {result.fields.length} fields extracted ·{" "}
                    {result.confidence}% confidence
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={resetUpload}>
                  Process another
                </Button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06] sm:grid-cols-3">
                {result.fields.slice(0, 6).map((field) => (
                  <div key={field.label} className="bg-ink-900 px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-600">
                      {field.label}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-200">
                      {field.value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-[10px] text-slate-500">
                  The document is now available in the register below.
                </p>
                <Badge variant="success">Pending association</Badge>
              </div>
            </div>
          ) : null}

          {!selectedFile && !result ? (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "PDF confirmation", icon: FileText, format: "PDF" },
                { label: "Excel / CSV", icon: FileSpreadsheet, format: "XLSX" },
                { label: "Email", icon: Mail, format: "EML" },
                { label: "SWIFT", icon: FileCode2, format: "SWIFT" },
              ].map((item) => (
                <div
                  key={item.format}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2"
                >
                  <item.icon className="h-3.5 w-3.5 text-slate-500" />
                  <div>
                    <p className="text-[10px] text-slate-300">{item.label}</p>
                    <p className="text-[8px] text-slate-600">
                      {item.format} supported
                    </p>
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
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {index < activePipeline.length - 1 ? (
                    <span
                      className={cn(
                        "h-6 w-px",
                        stage.status === "complete"
                          ? "bg-positive-500/20"
                          : "bg-white/[0.06]",
                      )}
                    />
                  ) : null}
                </div>
                <div className="pb-3">
                  <p
                    className={cn(
                      "text-[11px]",
                      stage.status === "pending"
                        ? "text-slate-500"
                        : "text-slate-200",
                    )}
                  >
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
              output is validated before it can influence a trade record.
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
              label: "Broker inflow",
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
            {(["PDF", "XLSX", "CSV", "EML", "MSG", "SWIFT"] as DocumentFormat[]).map(
              (format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ),
            )}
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
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
        {!ready ? (
          <TableSkeleton rows={7} />
        ) : (
          <DataTable
            columns={columns}
            data={filtered}
            pageSize={10}
            initialSort={[{ id: "received", desc: true }]}
            onRowClick={(row) => setSelected(row)}
            getRowId={(row) => row.id}
            emptyMessage="No documents match the current search and filters."
          />
        )}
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
            {selected?.linkedTradeId ? (
              <Link
                to={`/trades/${selected.linkedTradeId}`}
                className={buttonStyles("secondary", "md")}
              >
                View linked trade <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Link to="/trades" className={buttonStyles("secondary", "md")}>
                Manual matching <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </>
        }
      >
        {selected ? (
          <DocumentPreview document={selected} state={state} />
        ) : null}
      </Dialog>
    </div>
  );
}

function DocumentPreview({
  document,
  state,
}: {
  document: DocumentRow;
  state: ReturnType<typeof useApp>["state"];
}) {
  const confirmation = state.brokerConfirmations.find(
    (item) => item.id === document.id,
  );
  const uploaded = state.uploadedDocuments.find((item) => item.id === document.id);
  const fields: ExtractedField[] = confirmation
    ? [
        { label: "Trade reference", value: confirmation.tradeId, confidence: 99 },
        { label: "Instrument", value: confirmation.instrument.name, confidence: 96 },
        { label: "ISIN", value: confirmation.instrument.isin, confidence: 94 },
        { label: "Counterparty", value: confirmation.counterparty, confidence: 93 },
        {
          label: "Quantity",
          value: confirmation.quantity
            ? formatNumber(confirmation.quantity)
            : "Not extracted",
          confidence: confirmation.quantity ? 95 : 0,
        },
        {
          label: "Price",
          value: confirmation.price
            ? `${confirmation.price.toFixed(4)} ${confirmation.currency}`
            : "Not extracted",
          confidence: confirmation.price ? 97 : 0,
        },
        { label: "Trade date", value: formatDate(confirmation.tradeDate), confidence: 98 },
        {
          label: "Settlement date",
          value: formatDate(confirmation.settlementDate),
          confidence: 96,
        },
        { label: "Currency", value: confirmation.currency, confidence: 99 },
        {
          label: "Transaction type",
          value: confirmation.transactionType,
          confidence: 99,
        },
      ]
    : (uploaded?.extractedFields ?? []);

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
          {fields.map((field) => (
            <div key={field.label}>
              <p className="text-[7px] uppercase tracking-wider text-slate-500">
                {field.label}
              </p>
              <p className="mt-0.5 font-mono text-[9px] font-medium text-slate-800">
                {field.value}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-slate-300/70 px-5 py-2">
          <p className="text-[7px] text-slate-500">
            Synthetic document · proof-of-concept preview
          </p>
          <p className="text-[7px] text-slate-500">
            Extracted {document.confidence}% confidence
          </p>
        </div>
      </div>

      <div>
        <p className="mb-2 text-[10px] font-medium text-slate-400">
          Extraction confidence by field
        </p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {fields.slice(0, 8).map((field) => (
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
                {field.confidence === 0 ? "missing" : `${field.confidence}%`}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
