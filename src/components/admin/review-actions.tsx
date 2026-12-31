"use client";
import { useRef, useState } from "react";
import { moderateReview } from "@/app/actions/admin";

export function ReviewActions({
  id,
  status,
  customerName,
  productName,
}: {
  id: string;
  status: "pending" | "approved" | "rejected";
  customerName: string;
  productName: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: "approved" | "rejected" | "deleted") {
    setBusy(true);
    try {
      const f = new FormData();
      f.set("id", id);
      f.set("action", action);
      await moderateReview(f);
      dialogRef.current?.close();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {status !== "approved" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run("approved")}
          className="bg-ink px-3 py-1.5 text-sm font-medium text-chalk transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          Approve
        </button>
      )}
      {status !== "rejected" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run("rejected")}
          className="border border-ink px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-wall disabled:opacity-50"
        >
          Reject
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => dialogRef.current?.showModal()}
        className="link py-1 text-sm text-alert disabled:opacity-50"
      >
        Delete
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={`del-rev-${id}`}
        className="m-auto w-[min(92vw,26rem)] border border-ink bg-paper p-6 text-ink backdrop:bg-black/60"
      >
        <h2 id={`del-rev-${id}`} className="title text-xl">Delete this review?</h2>
        <p className="mt-3 text-sm text-smoke">
          This permanently removes {customerName}&apos;s review for{" "}
          <strong className="font-semibold text-ink">{productName}</strong>. An audit log entry will be kept.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => dialogRef.current?.close()}
            className="btn btn-line min-h-10 px-4 text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run("deleted")}
            className="min-h-10 bg-alert px-4 text-sm font-medium text-chalk hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Deleting..." : "Confirm delete"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
