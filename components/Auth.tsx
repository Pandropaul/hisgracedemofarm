"use client";
import { useState } from "react";
import { db, must } from "@/lib/supabase";
import { btn, Field, input, useAction } from "./ui";
export default function Auth({ recovery, notice, onDone }: { recovery: boolean; notice: string; onDone: () => void }) {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [again, setAgain] = useState("");
  const { busy, run, setMsg, note } = useAction();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (recovery) {
      if (pw.length < 8 || pw !== again) return setMsg("Passwords must match and have 8 or more characters.");
      run(async () => { if (!(await db.auth.getSession()).data.session) throw new Error("This reset link has expired or was already used. Ask for a new one from the sign-in page."); await must(db.auth.updateUser({ password: pw })); await db.auth.signOut({ scope: "others" }).catch(() => {}); history.replaceState(null, "", "/"); onDone(); }, "Password changed.");
    } else run(async () => { await must(db.auth.signInWithPassword({ email: email.trim(), password: pw })); await db.rpc("log_access", { event: "SIGN IN" }); onDone(); }, "");
  };
  const forgot = () => {
    if (!email.trim()) return setMsg("Type your email first, then press Forgot password.");
    run(async () => { const { error } = await db.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }); if (!error) return;
      const m = error.message; throw new Error(/not authorized|sending/i.test(m) ? "The app could not send an email to this address. Ask the farm owner to set a new password for you, under Users." : /rate|seconds|too many/i.test(m) || error.status === 429 ? "Too many reset emails were asked for. Wait an hour, or ask the farm owner to set a new password for you, under Users." : m); }, "If that email has an account, a reset link was sent. Check spam too. If nothing comes in 5 minutes, ask the farm owner to set a new password for you.");
  };
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-3xl bg-white p-7 shadow-xl">
        <img src="/icon-192.png" alt="Farm logo" className="mx-auto h-28" />
        <h1 className="text-center text-xl font-bold text-green-900">{recovery ? "Set a new password" : "Sign in to His Grace Demo Farm"}</h1>
        {notice && <p className="rounded-xl bg-yellow-100 px-3 py-2 text-sm">{notice}</p>}{note}
        {!recovery && <Field label="Email"><input className={input} type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" /></Field>}
        <Field label={recovery ? "New password" : "Password"}><input className={input} type="password" required value={pw} onChange={e => setPw(e.target.value)} autoComplete={recovery ? "new-password" : "current-password"} /></Field>
        {recovery && <Field label="Repeat password"><input className={input} type="password" required value={again} onChange={e => setAgain(e.target.value)} /></Field>}
        <button className={`${btn} w-full`} disabled={busy}>{recovery ? "Save password" : "Sign in"}</button>
        {!recovery && <button type="button" onClick={forgot} className="w-full text-sm text-green-900 underline">Forgot password?</button>}
      </form>
    </main>);
}
