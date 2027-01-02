"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import type { State } from "@/app/actions/account";
import { deleteCategory, saveCategory } from "@/app/actions/admin";
import { slugifyCategory } from "@/lib/media-refs";
import { Area, Field, Note, Select, Working } from "../ui/form";
import { Pill } from "./ui";

export type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  position: number;
  productCount: number;
  orderItemCount: number;
  productNames: string[];
};

export function CategoryManager({ categories }: { categories: CategoryRow[] }) {
  const [createState, createAction, creating] = useActionState<State, FormData>(saveCategory, {});
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [newDesc, setNewDesc] = useState("");

  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [deleting, setDeleting] = useState<CategoryRow | null>(null);
  const [banner, setBanner] = useState<State>({});

  useEffect(() => {
    if (createState.ok) {
      setNewName("");
      setNewSlug("");
      setSlugTouched(false);
      setNewDesc("");
      setBanner(createState);
    } else if (createState.error) {
      setBanner({});
    }
  }, [createState]);

  const handleNameChange = (val: string) => {
    setNewName(val);
    if (!slugTouched) setNewSlug(slugifyCategory(val));
  };

  return (
    <div className="space-y-10">
      <Note state={banner} />

      <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label="Existing categories" className="min-w-0">
          {categories.length === 0 ? (
            <p className="border-t border-line py-10 text-smoke">No categories yet. Create your first clothing category on the right.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left">
                <thead>
                  <tr className="border-b border-ink text-sm">
                    <th className="py-2 pr-4 font-semibold">Category</th>
                    <th className="py-2 pr-4 font-semibold">Slug</th>
                    <th className="py-2 pr-4 font-semibold">Description</th>
                    <th className="py-2 pr-4 font-semibold">Products</th>
                    <th className="py-2 pr-4 font-semibold">Order refs</th>
                    <th className="py-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="[&>tr]:border-b [&>tr]:border-line [&_td]:py-3 [&_td]:pr-4 [&_td]:align-middle">
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td className="font-semibold">{cat.name}</td>
                      <td>
                        <code className="bg-wall px-1.5 py-0.5 text-sm">{cat.slug}</code>
                      </td>
                      <td className="max-w-xs text-sm text-smoke">
                        {cat.description || <span className="italic text-smoke/70">No description</span>}
                      </td>
                      <td className="tabular-nums">
                        {cat.productCount > 0 ? <Pill strong>{cat.productCount}</Pill> : <span className="text-smoke">0</span>}
                      </td>
                      <td className="tabular-nums text-sm text-smoke">
                        {cat.orderItemCount > 0 ? cat.orderItemCount : "0"}
                      </td>
                      <td className="whitespace-nowrap !pr-0 text-right">
                        <div className="flex justify-end gap-4">
                          <button
                            type="button"
                            onClick={() => { setBanner({}); setEditing(cat); }}
                            className="link py-1 text-sm"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => { setBanner({}); setDeleting(cat); }}
                            className="link py-1 text-sm text-alert"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-label="Create category" className="border border-line bg-chalk/60 p-5">
          <h2 className="mb-4 text-lg font-semibold">Add a category</h2>
          <p className="mb-5 text-sm text-smoke">
            Add clothing categories such as T-shirts, Pants, Jerseys, Shirts, Hoodies, or Shorts.
          </p>
          <form action={createAction} className="space-y-4">
            <Field
              label="Category name"
              name="name"
              required
              maxLength={60}
              value={newName}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. Pants"
            />
            <Field
              label="Slug"
              name="slug"
              maxLength={60}
              value={newSlug}
              onChange={(e) => { setSlugTouched(true); setNewSlug(e.target.value.toLowerCase()); }}
              placeholder="e.g. pants"
              hint="Used in shop URLs like /shop?category=pants"
            />
            <Area
              label="Description"
              name="description"
              maxLength={300}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Optional short description"
            />
            <Note state={{ error: createState.error }} />
            <button type="submit" disabled={creating} className="btn w-full min-h-11">
              {creating ? <Working>Creating</Working> : "Create category"}
            </button>
          </form>
        </section>
      </div>

      {editing && (
        <EditCategoryDialog
          key={editing.id}
          category={editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setBanner({ ok: msg }); setEditing(null); }}
        />
      )}

      {deleting && (
        <DeleteCategoryDialog
          key={deleting.id}
          category={deleting}
          others={categories.filter((c) => c.id !== deleting.id)}
          onClose={() => setDeleting(null)}
          onDeleted={(msg) => { setBanner({ ok: msg }); setDeleting(null); }}
        />
      )}
    </div>
  );
}

function EditCategoryDialog({
  category,
  onClose,
  onSaved,
}: {
  category: CategoryRow;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, busy] = useActionState<State, FormData>(saveCategory, {});
  const [name, setName] = useState(category.name);
  const [slug, setSlug] = useState(category.slug);
  const [description, setDescription] = useState(category.description);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (state.ok) {
      ref.current?.close();
      onSaved(state.ok);
    }
  }, [state, onSaved]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      aria-labelledby={`edit-cat-${category.id}`}
      className="m-auto w-[min(94vw,30rem)] border border-ink bg-paper p-6 text-ink backdrop:bg-black/60"
    >
      <h2 id={`edit-cat-${category.id}`} className="title text-2xl">Edit category</h2>
      {category.productCount > 0 && (
        <p className="mt-2 text-sm text-smoke">
          Changing the slug will safely update {category.productCount} assigned {category.productCount === 1 ? "product" : "products"}.
        </p>
      )}
      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="id" value={category.id} />
        <Field label="Category name" name="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Slug" name="slug" required maxLength={60} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
        <Area label="Description" name="description" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        <Note state={{ error: state.error }} />
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-line min-h-10 px-4 text-sm">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn min-h-10 px-5 text-sm">
            {busy ? <Working>Saving</Working> : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function DeleteCategoryDialog({
  category,
  others,
  onClose,
  onDeleted,
}: {
  category: CategoryRow;
  others: CategoryRow[];
  onClose: () => void;
  onDeleted: (msg: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, busy] = useActionState<State, FormData>(deleteCategory, {});
  const [reassignTo, setReassignTo] = useState(others[0]?.id ?? "");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (state.ok) {
      ref.current?.close();
      onDeleted(state.ok);
    }
  }, [state, onDeleted]);

  const needsReassign = category.productCount > 0;
  const blockedNoTarget = needsReassign && others.length === 0;

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      aria-labelledby={`del-cat-${category.id}`}
      className="m-auto w-[min(94vw,30rem)] border border-ink bg-paper p-6 text-ink backdrop:bg-black/60"
    >
      <h2 id={`del-cat-${category.id}`} className="title text-2xl">Delete &ldquo;{category.name}&rdquo;?</h2>

      {needsReassign ? (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-ink">
            <strong>{category.productCount}</strong> {category.productCount === 1 ? "product is" : "products are"} currently assigned to this category:
          </p>
          <p className="border-l-2 border-ink bg-wall px-3 py-2 text-ink">
            {category.productNames.slice(0, 5).join(", ")}
            {category.productCount > 5 ? ` and ${category.productCount - 5} more` : ""}
          </p>
          <p className="text-smoke">
            Products are never deleted when removing a category. Choose another category to reassign them first.
            {category.orderItemCount > 0 && ` Historical order records (${category.orderItemCount} item refs) remain preserved.`}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-smoke">
          This category has no assigned products.
          {category.orderItemCount > 0
            ? ` Historical order records (${category.orderItemCount} item refs) remain preserved.`
            : " It will be permanently removed."}
        </p>
      )}

      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="id" value={category.id} />
        {needsReassign && (
          blockedNoTarget ? (
            <p className="text-sm font-medium text-alert">
              Create another category first so these products can be reassigned before deleting &ldquo;{category.name}&rdquo;.
            </p>
          ) : (
            <Select
              label="Reassign assigned products to"
              name="reassignTo"
              required
              value={reassignTo}
              onChange={(e) => setReassignTo(e.target.value)}
            >
              <option value="">Choose a category</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>{o.name} ({o.slug})</option>
              ))}
            </Select>
          )
        )}
        <Note state={{ error: state.error }} />
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-line min-h-10 px-4 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || blockedNoTarget || (needsReassign && !reassignTo)}
            className="min-h-10 bg-alert px-4 text-sm font-medium text-chalk transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Deleting..." : needsReassign ? "Reassign & delete" : "Confirm delete"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
