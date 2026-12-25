import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";

export interface DeleteTradeTarget {
  id: string;
  tradeId: string;
  instrumentName: string;
  counterparty: string;
  status: string;
  isProcessed: boolean;
}

interface DeleteTradeDialogProps {
  open: boolean;
  trade: DeleteTradeTarget | null;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteTradeDialog({
  open,
  trade,
  onClose,
  onDeleted,
}: DeleteTradeDialogProps) {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const [confirmReference, setConfirmReference] = useState("");
  const [reason, setReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  const role = state.currentUser?.role;
  const canDeletePending =
    role === "admin" || role === "ops_manager" || role === "analyst";
  const canDeleteProcessed = role === "admin" || role === "ops_manager";
  const authorized = trade
    ? trade.isProcessed
      ? canDeleteProcessed
      : canDeletePending
    : false;
  const referenceMatches = trade
    ? confirmReference.trim().toLowerCase() === trade.tradeId.trim().toLowerCase()
    : false;

  useEffect(() => {
    if (open) {
      setConfirmReference("");
      setReason("");
      setDeleting(false);
    }
  }, [open, trade?.id]);

  const submit = async () => {
    if (!trade || !authorized || !referenceMatches || deleting) return;
    setDeleting(true);
    try {
      await actions.deleteTrade(
        trade.id,
        confirmReference.trim(),
        reason.trim() || undefined,
      );
      toast({
        title: "Trade record deleted",
        description: `${trade.tradeId} was removed and the deletion was written to the audit trail.`,
        type: "success",
      });
      onClose();
      onDeleted();
    } catch (error) {
      toast({
        title: "Deletion failed",
        description:
          error instanceof Error
            ? error.message
            : "The trade record could not be deleted.",
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog
      open={open && trade !== null}
      onClose={() => {
        if (!deleting) onClose();
      }}
      title="Delete trade record"
      description="This action cannot be undone once confirmed."
      size="md"
      footer={
        <>
          <Button
            variant="ghost"
            size="md"
            disabled={deleting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            size="md"
            loading={deleting}
            disabled={!authorized || !referenceMatches}
            onClick={() => void submit()}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete trade
          </Button>
        </>
      }
    >
      {trade ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-critical-500/25 bg-critical-500/[0.06] px-3.5 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-critical-400" />
            <div className="min-w-0 text-[11px] leading-relaxed text-slate-300">
              <p className="font-medium text-critical-300">
                Confirm deletion of {trade.tradeId}
              </p>
              <p className="mt-1 text-slate-400">
                Linked match results, exceptions and confirmations will be
                removed. Historical audit events are preserved and a deletion
                entry with your user, timestamp and trade ID is recorded.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-white/[0.02]">
            {[
              { label: "Trade reference", value: trade.tradeId, mono: true },
              { label: "Internal record ID", value: trade.id, mono: true },
              { label: "Instrument", value: trade.instrumentName },
              { label: "Counterparty", value: trade.counterparty },
              {
                label: "Record status",
                value: (
                  <Badge variant={trade.isProcessed ? "warning" : "neutral"} className="capitalize">
                    {trade.status}
                  </Badge>
                ),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-4 border-b border-white/[0.05] px-3.5 py-2 last:border-b-0"
              >
                <span className="text-[10px] text-slate-500">{item.label}</span>
                <span
                  className={
                    typeof item.value === "string"
                      ? `text-right text-[11px] text-slate-200 ${item.mono ? "font-mono" : ""}`
                      : "text-right text-[11px] text-slate-200"
                  }
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>

          {!authorized ? (
            <p className="rounded-lg border border-caution-500/25 bg-caution-500/[0.06] px-3.5 py-2.5 text-[11px] leading-relaxed text-caution-300">
              {trade.isProcessed
                ? "This record has already been processed. Only an operations manager or administrator can delete it."
                : "Your role does not permit deleting trade records."}
            </p>
          ) : null}

          <div>
            <Label htmlFor="delete-trade-confirm">
              Type <span className="font-mono text-slate-300">{trade.tradeId}</span>{" "}
              to confirm
            </Label>
            <Input
              id="delete-trade-confirm"
              value={confirmReference}
              onChange={(event) => setConfirmReference(event.target.value)}
              placeholder={trade.tradeId}
              autoComplete="off"
              disabled={!authorized || deleting}
            />
          </div>

          <div>
            <Label htmlFor="delete-trade-reason">Reason (optional)</Label>
            <Input
              id="delete-trade-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Duplicate ingestion or incorrect trade booking"
              disabled={!authorized || deleting}
            />
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
