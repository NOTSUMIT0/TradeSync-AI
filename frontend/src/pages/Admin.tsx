import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock4,
  RefreshCcw,
  ShieldCheck,
  UserCheck,
  Trash2,
  UserX,
  XCircle,
} from "lucide-react";
import type {
  DeletionRequestRead,
  UserApprovalStatus,
  UserRead,
} from "@/types";
import {
  approveDeletionRequest,
  approveUser,
  listAdminUsers,
  listDeletionRequests,
  rejectDeletionRequest,
  rejectUser,
} from "@/lib/api";
import { useApp } from "@/store/AppStore";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/utils";

type Filter = "pending" | "approved" | "rejected" | "all";

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  ops_manager: "Operations manager",
  analyst: "Analyst",
  viewer: "Viewer",
};

function approvalVariant(
  status: UserApprovalStatus,
): "success" | "warning" | "danger" | "neutral" {
  if (status === "approved") return "success";
  if (status === "pending") return "warning";
  if (status === "rejected") return "danger";
  return "neutral";
}

export function AdminPage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const isAdmin = state.currentUser?.role === "admin";
  const [users, setUsers] = useState<UserRead[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequestRead[]>([]);
  const [filter, setFilter] = useState<Filter>("pending");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<UserRead | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [result, deletions] = await Promise.all([
        listAdminUsers(filter === "all" ? {} : { approval_status: filter }),
        listDeletionRequests({ status: "pending" }),
      ]);
      setUsers(result);
      setDeletionRequests(deletions);
    } catch (error) {
      toast({
        title: "Could not load users",
        description:
          error instanceof Error ? error.message : "Unable to load users.",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [filter, isAdmin, toast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const counts = useMemo(
    () => ({
      pending: users.filter((user) => user.approval_status === "pending").length,
      deletions: deletionRequests.length,
    }),
    [deletionRequests, users],
  );

  const handleApprove = async (user: UserRead) => {
    setBusyId(user.id);
    try {
      await approveUser(user.id);
      toast({
        title: "Account approved",
        description: `${user.email} can now sign in.`,
        type: "success",
      });
      await loadUsers();
      await actions.refresh().catch(() => undefined);
    } catch (error) {
      toast({
        title: "Approval failed",
        description:
          error instanceof Error ? error.message : "Unable to approve user.",
        type: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletionReview = async (
    request: DeletionRequestRead,
    approve: boolean,
  ) => {
    setBusyId(`deletion-${request.id}`);
    try {
      if (approve) {
        await approveDeletionRequest(request.id);
      } else {
        await rejectDeletionRequest(request.id);
      }
      toast({
        title: approve ? "Deletion approved" : "Deletion rejected",
        description: `${request.entity_type === "document" ? "Document" : "Trade"} ${request.entity_label} ${
          approve ? "has been removed from the active workspace." : "will be retained."
        }`,
        type: "success",
      });
      await loadUsers();
      await actions.refresh().catch(() => undefined);
    } catch (error) {
      toast({
        title: "Review failed",
        description:
          error instanceof Error ? error.message : "Unable to review deletion request.",
        type: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await rejectUser(rejectTarget.id, rejectReason.trim() || undefined);
      toast({
        title: "Registration rejected",
        description: `${rejectTarget.email} was denied access.`,
        type: "success",
      });
      setRejectTarget(null);
      setRejectReason("");
      await loadUsers();
    } catch (error) {
      toast({
        title: "Rejection failed",
        description:
          error instanceof Error ? error.message : "Unable to reject user.",
        type: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <PageHeader
          eyebrow="Administration"
          title="Admin"
          description="Account approval is restricted to administrators."
        />
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <ShieldCheck className="h-8 w-8 text-slate-600" />
            <p className="text-sm font-medium text-slate-200">
              Administrator access required
            </p>
            <p className="max-w-md text-xs text-slate-500">
              Only an administrator can approve or reject registration requests.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Admin"
        description="Approve new user registrations before they can access the workspace."
        meta={
          <Badge variant={counts.pending > 0 ? "warning" : "success"}>
            {counts.pending > 0 ? (
              <>
                <Clock4 className="h-3 w-3" /> {counts.pending} pending
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3 w-3" /> No pending requests
              </>
            )}
          </Badge>
        }
        actions={
          <Button
            variant="secondary"
            size="md"
            type="button"
            onClick={() => void loadUsers()}
            loading={loading}
          >
            <RefreshCcw className="h-3.5 w-3.5" /> Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>User registrations</CardTitle>
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/[0.06] bg-white/[0.02] p-1">
            {(["pending", "approved", "rejected", "all"] as Filter[]).map(
              (item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-medium capitalize transition ${
                    filter === item
                      ? "bg-accent-500/15 text-accent-200"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {item}
                </button>
              ),
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loading && users.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Loading user accounts…
            </p>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No {filter === "all" ? "" : `${filter} `}accounts found.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {users.map((user) => (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-medium text-slate-200">
                        {user.full_name}
                      </p>
                      <Badge variant="outline" className="text-[9px]">
                        {ROLE_LABELS[user.role] ?? user.role}
                      </Badge>
                      <Badge
                        variant={approvalVariant(user.approval_status)}
                        className="text-[9px] capitalize"
                      >
                        {user.approval_status}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-slate-500">
                      {user.email}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-600">
                      Registered {formatDateTime(user.created_at)}
                      {user.approved_at
                        ? ` · Reviewed ${formatDateTime(user.approved_at)}`
                        : ""}
                      {user.rejection_reason
                        ? ` · Reason: ${user.rejection_reason}`
                        : ""}
                    </p>
                  </div>
                  {user.approval_status === "pending" ? (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={busyId === user.id}
                        disabled={busyId !== null}
                        onClick={() => void handleApprove(user)}
                      >
                        <UserCheck className="h-3 w-3" /> Approve
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busyId !== null}
                        onClick={() => {
                          setRejectTarget(user);
                          setRejectReason("");
                        }}
                      >
                        <UserX className="h-3 w-3" /> Reject
                      </Button>
                    </div>
                  ) : user.approval_status === "rejected" ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-critical-300">
                      <XCircle className="h-3 w-3" /> Access denied
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] text-positive-400">
                      <CheckCircle2 className="h-3 w-3" /> Active
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Pending deletion requests</CardTitle>
            <p className="mt-1 text-[10px] text-slate-500">
              Documents and processed trades are soft-deleted only after an
              administrator approves the request. Audit history is preserved.
            </p>
          </div>
          <Badge variant={counts.deletions > 0 ? "warning" : "neutral"}>
            <Trash2 className="h-3 w-3" /> {counts.deletions} pending
          </Badge>
        </CardHeader>
        <CardContent>
          {deletionRequests.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No pending document or trade deletion requests.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {deletionRequests.map((request) => (
                <div
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={request.entity_type === "document" ? "accent" : "outline"}
                        className="text-[9px] capitalize"
                      >
                        {request.entity_type}
                      </Badge>
                      <p className="text-xs font-medium text-slate-200">
                        {request.entity_label}
                      </p>
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">
                      Requested by {request.requested_by_name ?? request.requested_by_id} ·{" "}
                      {formatDateTime(request.created_at)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-600">
                      Reason: {request.reason ?? "Not provided"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busyId === `deletion-${request.id}`}
                      disabled={busyId !== null}
                      onClick={() => void handleDeletionReview(request, true)}
                    >
                      <CheckCircle2 className="h-3 w-3" /> Approve deletion
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busyId !== null}
                      onClick={() => void handleDeletionReview(request, false)}
                    >
                      <XCircle className="h-3 w-3" /> Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title="Reject registration"
        description={
          rejectTarget
            ? `Deny access for ${rejectTarget.full_name} (${rejectTarget.email}).`
            : ""
        }
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={busyId === rejectTarget?.id}
              onClick={() => void handleReject()}
            >
              Reject account
            </Button>
          </>
        }
      >
        <label className="block text-[11px] text-slate-400">
          Reason (optional)
          <Textarea
            className="mt-1.5"
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="Explain why the registration was denied"
            maxLength={1000}
          />
        </label>
      </Dialog>
    </div>
  );
}
