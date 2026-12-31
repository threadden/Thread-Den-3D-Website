"use client";
import { type FormEvent, startTransition } from "react";
/** Submits to a server action without React clearing the form, so an error never costs the person their typing. */
export const keep = (act: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(() => act(f)); };
