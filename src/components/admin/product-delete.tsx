"use client";
import { useActionState, useEffect, useRef } from "react";
import type { State } from "@/app/actions/account";
import { deleteProduct } from "@/app/actions/admin";
import { Note } from "../ui/form";

export function DeleteProductButton({
  id,
  name,
  redirectToList = false,
  className = "link py-1 text-sm text-alert",
  onDeleted,
}: {
  id: string;
  name: string;
  redirectToList?: boolean;
  className?: string;
  onDeleted?: (msg: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, busy] = useActionState<State, FormData>(deleteProduct, {});

  useEffect(() => {
    if (state.ok) {
      dialogRef.current?.close();
      onDeleted?.(state.ok);
    }
  }, [state, onDeleted]);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className={className}
      >
        Delete product
      </button>

      <dialog
        ref={dialogRef}
        onCancel={(e) => { if (busy) e.preventDefault(); }}
        aria-labelledby={`del-prod-${id}`}
        className="m-auto w-[min(94vw,28rem)] border border-ink bg-paper p-6 text-ink backdrop:bg-black/60"
      >
        <h2 id={`del-prod-${id}`} className="title text-2xl">Delete &ldquo;{name}&rdquo;?</h2>
        <p className="mt-3 text-sm leading-relaxed text-smoke">
          This permanently removes <strong className="font-semibold text-ink">{name}</strong> from your catalogue.
          Historical orders, payment records, customer reviews, and customer details are safely preserved.
          Uploaded images and 3D models are only deleted if no other product or record uses them.
        </p>
        <form action={action} className="mt-5 space-y-4">
          <input type="hidden" name="id" value={id} />
          {redirectToList && <input type="hidden" name="redirectToList" value="1" />}
          <Note state={{ error: state.error }} />
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => dialogRef.current?.close()}
              className="btn btn-line min-h-10 px-4 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-10 bg-alert px-4 text-sm font-medium text-chalk transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Deleting..." : "Confirm delete"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
