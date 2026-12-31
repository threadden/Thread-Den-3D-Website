"use client";
import { Minus, Plus } from "lucide-react";
import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, useId } from "react";
import { useFormStatus } from "react-dom";

type Base = { label: string; error?: string; hint?: string; className?: string };
function Wrap({ id, label, error, hint, className, children }: Base & { id: string; children: ReactNode }) {
  return <div className={className}><label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>{children}{(error || hint) && <p id={`${id}-n`} className={`mt-1.5 text-sm ${error ? "text-alert" : "text-smoke"}`} role={error ? "alert" : undefined}>{error ?? hint}</p>}</div>;
}
const aria = (id: string, p: Base) => ({ id, "aria-invalid": !!p.error, "aria-describedby": p.error || p.hint ? `${id}-n` : undefined });
export function Field({ label, error, hint, className, ...p }: Base & InputHTMLAttributes<HTMLInputElement>) { const id = useId(); const b = { label, error, hint, className }; return <Wrap id={id} {...b}><input className="field" {...aria(id, b)} {...p} /></Wrap>; }
export function Area({ label, error, hint, className, ...p }: Base & TextareaHTMLAttributes<HTMLTextAreaElement>) { const id = useId(); const b = { label, error, hint, className }; return <Wrap id={id} {...b}><textarea className="field" {...aria(id, b)} {...p} /></Wrap>; }
export function Select({ label, error, hint, className, children, ...p }: Base & SelectHTMLAttributes<HTMLSelectElement>) { const id = useId(); const b = { label, error, hint, className }; return <Wrap id={id} {...b}><select className="field" {...aria(id, b)} {...p}>{children}</select></Wrap>; }
export function Submit({ children, busy, className = "", line, disabled, wait }: { children: ReactNode; busy?: string; className?: string; line?: boolean; disabled?: boolean; wait?: boolean }) {
  const pending = useFormStatus().pending || wait;
  return <button className={`btn ${line ? "btn-line" : ""} ${className}`} disabled={pending || disabled}>{pending ? <Working>{busy ?? "Saving"}</Working> : children}</button>;
}
export const Working = ({ children }: { children: ReactNode }) => <span className="inline-flex items-center gap-3">{children}<span className="stitch working w-10" /></span>;
export function Note({ state }: { state: { error?: string; ok?: string } }) { return <div aria-live="polite">{state.error ? <p role="alert" className="border-l-2 border-alert pl-3 font-medium text-alert">{state.error}</p> : state.ok ? <p className="border-l-2 border-ink pl-3 font-medium">{state.ok}</p> : null}</div>; }
export function Qty({ value, onChange, max = 10, label }: { value: number; onChange: (n: number) => void; max?: number; label: string }) {
  const b = "grid size-11 place-items-center disabled:text-[#a9a49a]";
  return <div className="inline-flex items-center border border-[#8f8a80]" role="group" aria-label={`Quantity of ${label}`}><button type="button" className={b} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="One less"><Minus size={16} /></button><span className="min-w-7 text-center font-medium" aria-live="polite">{value}</span><button type="button" className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="One more"><Plus size={16} /></button></div>;
}
