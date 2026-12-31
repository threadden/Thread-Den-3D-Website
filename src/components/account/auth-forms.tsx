"use client";
import Link from "next/link";
import { useActionState } from "react";
import { forgot, reset, signIn, signUp, type State } from "@/app/actions/account";
import { Field, Note, Submit } from "../ui/form";
const init: State = {};
export function SignIn({ next }: { next?: string }) {
  const [s, act] = useActionState(signIn, init);
  return <form action={act} noValidate className="space-y-4"><Note state={s} />{next && <input type="hidden" name="next" value={next} />}<Field label="Email" name="email" type="email" autoComplete="email" defaultValue={s.values?.email} error={s.fields?.email} /><Field label="Password" name="password" type="password" autoComplete="current-password" error={s.fields?.password} /><Submit busy="Signing in" className="w-full">Sign in</Submit><p className="flex justify-between gap-4"><Link href="/forgot" className="link py-2">Forgot password</Link><Link href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link py-2">Create an account</Link></p></form>;
}
export function SignUp({ next }: { next?: string }) {
  const [s, act] = useActionState(signUp, init);
  return <form action={act} noValidate className="space-y-4"><Note state={s} />{next && <input type="hidden" name="next" value={next} />}<Field label="Name" name="name" autoComplete="name" defaultValue={s.values?.name} error={s.fields?.name} /><Field label="Email" name="email" type="email" autoComplete="email" defaultValue={s.values?.email} error={s.fields?.email} /><Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters" error={s.fields?.password} /><Submit busy="Creating account" className="w-full">Create account</Submit><p>Already have one? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">Sign in</Link></p></form>;
}
export function Forgot() {
  const [s, act] = useActionState(forgot, init);
  return <form action={act} noValidate className="space-y-4"><Note state={s} />{!s.ok && <><Field label="Email" name="email" type="email" autoComplete="email" defaultValue={s.values?.email} error={s.fields?.email} /><Submit busy="Sending" className="w-full">Email me a reset link</Submit></>}<Link href="/login" className="link inline-block py-2">Back to sign in</Link></form>;
}
export function Reset({ token }: { token: string }) {
  const [s, act] = useActionState(reset, init);
  return <form action={act} noValidate className="space-y-4"><Note state={s} /><input type="hidden" name="token" value={token} /><Field label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters" error={s.fields?.password} /><Submit className="w-full">Save password</Submit>{s.error && <Link href="/forgot" className="link inline-block py-2">Get a new link</Link>}</form>;
}
