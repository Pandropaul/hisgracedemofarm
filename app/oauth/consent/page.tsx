"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/supabase";
import Auth from "@/components/Auth";
import { btn, ghost } from "@/components/ui";
type Ask = { authorization_id: string; redirect_uri: string; client: { name: string }; user: { email: string } };
/** the page people see when Claude asks to connect to the farm */
export default function Consent() {
  const [step, setStep] = useState<"load" | "login" | "ask" | "error">("load"), [ask, setAsk] = useState<Ask>(), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const fail = (m: string) => { setErr(m); setStep("error"); }, id = () => new URLSearchParams(location.search).get("authorization_id") ?? "";
  // only ever leave for a web address or this computer, never a script
  const leave = (to: string) => { const u = new URL(to); if (u.protocol === "https:" || ["localhost", "127.0.0.1"].includes(u.hostname) || !/^(javascript|data|vbscript|file|blob):$/.test(u.protocol)) location.href = to; else fail("This address is not safe to open."); };
  const start = async () => {
    if (!id()) return fail("Open this page from Claude. There is nothing to approve here.");
    const { data: { user } } = await db.auth.getUser(); if (!user) return setStep("login");
    const { data: p } = await db.from("profiles").select("active").eq("id", user.id).maybeSingle(); if (!p?.active) return fail("Your account is not active. Ask the owner.");
    const { data, error } = await db.auth.oauth.getAuthorizationDetails(id()); if (error) return fail(error.message);
    if ("authorization_id" in data!) { setAsk(data as unknown as Ask); setStep("ask"); } else leave(data!.redirect_url);
  };
  useEffect(() => { start().catch(e => fail(e.message)); }, []);
  const decide = async (yes: boolean) => { setBusy(true); const { data, error } = await (yes ? db.auth.oauth.approveAuthorization(id(), { skipBrowserRedirect: true }) : db.auth.oauth.denyAuthorization(id(), { skipBrowserRedirect: true })); if (error) { setBusy(false); return fail(error.message); } leave(data!.redirect_url); };
  if (step === "login") return <Auth recovery={false} notice="Sign in to connect an AI assistant." onDone={() => { setStep("load"); start().catch(e => fail(e.message)); }} />;
  return <main className="flex min-h-screen items-center justify-center p-4"><div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl"><img src="/icon-192.png" alt="Farm logo" className="mx-auto h-24" />
    {step === "load" && <p className="mt-4 text-center">Loading…</p>}{step === "error" && <p role="alert" className="mt-4 rounded-xl bg-red-600 px-4 py-3 font-semibold text-white">{err}</p>}
    {step === "ask" && ask && <><h1 className="mt-3 text-center text-xl font-bold text-green-900">Connect {ask.client.name} to the farm?</h1><p className="mt-3 text-sm">Signed in as <b>{ask.user.email}</b>. After you allow it, you go back to <b>{new URL(ask.redirect_uri).host || ask.redirect_uri}</b>.</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm"><li>It can read every record your account can see.</li><li>It can add records in your name.</li><li>It cannot change, approve or delete anything in the farm records.</li></ul><p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm">Only allow this if you started it yourself just now.</p>
      <div className="mt-5 flex justify-center gap-2"><button className={btn} disabled={busy} onClick={() => decide(true)}>Allow</button><button className={ghost} disabled={busy} onClick={() => decide(false)}>Do not allow</button></div></>}</div></main>;
}
