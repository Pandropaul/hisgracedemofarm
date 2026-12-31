"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { Act, btn, Card, Field, input, useAction, type Settings } from "./ui";
type Grant = { client: { id: string; name: string }; granted_at: string };
/** lets Claude, or another assistant that speaks MCP, read and add farm records as the person who connects it */
export default function AiAccess({ settings, reload }: { settings: Settings; reload: () => Promise<void> }) {
  const [url, setUrl] = useState(""), [grants, setGrants] = useState<Grant[]>([]), { busy, run, note } = useAction(), ai = settings.ai ?? "off";
  const load = async () => { const { data } = await db.auth.oauth.listGrants(); setGrants((data ?? []) as Grant[]); }; useEffect(() => { setUrl(location.origin + "/api/mcp"); load().catch(() => {}); }, []);
  return <Card title="AI assistant (MCP server)">{note}<p className="mb-3 text-sm text-slate-600">Connect Claude to ask questions such as “How did the broilers do this month?” or to add records by typing. It sees only what the person who connects it can see. It can add records, but it cannot change, approve or delete them, and money it adds waits for your approval.</p>
    <div className="max-w-sm"><Field label="Who may connect an assistant"><select className={input} value={ai} disabled={busy} onChange={e => { const v = e.target.value as Settings["ai"]; run(async () => { await must(db.from("app_settings").upsert({ id: 1, data: { ...settings, ai: v } })); await reload(); }); }}><option value="off">Nobody (off)</option><option value="owner">Only the owner</option><option value="managers">Owner and managers</option><option value="all">Everyone with an account</option></select></Field></div>
    {ai !== "off" && <><div className="mt-4 flex max-w-xl items-end gap-2"><div className="flex-1"><Field label="Address to give Claude"><input readOnly className={input} value={url} onFocus={e => e.target.select()} /></Field></div><button type="button" className={btn} onClick={() => run(() => navigator.clipboard.writeText(url), "Address copied.")}>Copy</button></div>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm"><li>In Claude open Customize, then Connectors, and press Add custom connector.</li><li>Paste the address and press Add, then Connect.</li><li>Sign in with your farm email and password, then press Allow.</li></ol></>}
    {grants.length > 0 && <div className="mt-4"><b className="text-sm">Connected to your account</b><ul className="mt-1 space-y-1">{grants.map(g => <li key={g.client.id} className="flex items-center gap-2 text-sm">{g.client.name}, since {g.granted_at.slice(0, 10)} <Act icon="no" tone="red" label={`Disconnect ${g.client.name}`} onClick={() => run(async () => { await must(db.auth.oauth.revokeGrant({ clientId: g.client.id })); await load(); }, "Disconnected.")} /></li>)}</ul></div>}</Card>;
}
