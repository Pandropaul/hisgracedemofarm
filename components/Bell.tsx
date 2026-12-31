"use client";
import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/supabase";
import { ugx, n } from "@/lib/calc";
import { isBoss, type Me } from "./ui";
type Note = { id: string; at: string; text: string; tab?: string };
const what: Record<string, string> = { transactions: "entry", records: "record", products: "product", profiles: "user", documents: "document", delete_requests: "delete request", departments: "department", app_settings: "farm details" };
export default function Bell({ me, go }: { me: Me; go: (t: string) => void }) {
  const [list, setList] = useState<Note[]>([]), [open, setOpen] = useState(false), [seen, setSeen] = useState(""), box = useRef<HTMLDivElement>(null), key = "seen-" + me.id;
  const load = async () => {
    if (isBoss(me)) {
      const [log, people] = await Promise.all([db.from("audit_log").select("*").order("id", { ascending: false }).limit(30), db.from("profiles").select("id,full_name")]);
      const names = Object.fromEntries((people.data ?? []).map(p => [p.id, p.full_name]));
      setList((log.data ?? []).map(x => { const who = names[x.user_id] ?? "System", d = x.new_data ?? {}, old = x.old_data ?? {}; let text = `${who} ${x.action === "INSERT" ? "added a" : "changed a"} ${what[x.table_name] ?? "record"}`, tab = "Audit";
        if (!x.table_name) text = `${who} ${x.action === "SIGN IN" ? "signed in" : x.action === "TIMED OUT" ? "was signed out after no activity" : "signed out"}`;
        else if (x.table_name === "transactions") { tab = "Entries"; text = `${who} ${x.action === "INSERT" ? "added" : d.deleted_at ? "deleted" : d.status !== old.status ? d.status : "changed"} ${d.kind === "income" ? "income" : "expense"} ${ugx(n(d.amount))}${d.description ? ": " + d.description : ""}`; if (d.status === "pending") { text += " (needs owner approval)"; tab = "Approvals"; } }
        else if (x.table_name === "records") text = `${who} ${x.action === "INSERT" ? "added" : d.deleted_at ? "deleted" : "updated"} ${d.form}`;
        else if (x.table_name === "corrections") { tab = "Approvals"; text = x.action === "INSERT" ? `${who} asked for a correction: ${d.reason}` : `${who} ${d.status} a correction`; }
        else if (x.table_name === "delete_requests") { tab = "Approvals"; text = x.action === "INSERT" ? `${who} asked to delete an entry: ${d.reason}` : `${who} ${d.status} a delete request`; }
        else if (x.table_name === "products") { tab = "Prices"; text = `${who} ${x.action === "INSERT" ? "added" : "updated"} ${d.name}`; }
        return { id: String(x.id), at: x.at, text, tab }; }));
    } else {
      const { data } = await db.from("transactions").select("id,description,amount,status,decided_at").eq("created_by", me.id).not("decided_at", "is", null).order("decided_at", { ascending: false }).limit(20);
      const { data: fixes } = await db.from("corrections").select("id,reason,status,decided_at").eq("requested_by", me.id).not("decided_at", "is", null).order("decided_at", { ascending: false }).limit(20);
      setList([...(fixes ?? []).map(x => ({ id: x.id, at: x.decided_at as string, tab: undefined as string | undefined, text: `Your correction (${x.reason}) was ${x.status}` })), ...(data ?? []).map(x => ({ id: x.id + x.decided_at, at: x.decided_at, tab: "Entries", text: `Your entry ${ugx(n(x.amount))}${x.description ? ` (${x.description})` : ""} was ${x.status}` }))].sort((a, b) => b.at.localeCompare(a.at)));
    }
  };
  useEffect(() => { setSeen(localStorage.getItem(key) ?? ""); load(); const t = setInterval(load, 60000); const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", out); return () => { clearInterval(t); document.removeEventListener("mousedown", out); }; }, []);
  const fresh = list.filter(x => x.at > seen).length;
  const toggle = () => { if (!open) { load(); if (list[0]) localStorage.setItem(key, list[0].at); } else setSeen(localStorage.getItem(key) ?? ""); setOpen(!open); };
  return <div ref={box} className="relative print:hidden"><button aria-label={`Notifications, ${fresh} new`} aria-expanded={open} onClick={toggle} className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white/85 text-xl shadow">🔔{fresh > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-xs font-bold leading-5 text-white">{fresh}</span>}</button>
    {open && <div className="absolute right-0 z-40 mt-2 max-h-96 w-80 max-w-[85vw] overflow-auto rounded-2xl bg-white p-2 text-left shadow-2xl"><b className="block px-2 py-1 text-green-900">Latest activity</b>{list.length ? list.map(x => <button key={x.id} className={`block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-yellow-100 ${x.at > seen ? "bg-green-50" : ""}`} onClick={() => { setOpen(false); if (x.tab) go(x.tab); }}>{x.text}<span className="block text-xs text-slate-500">{new Date(x.at).toLocaleString("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></button>) : <p className="p-3 text-sm text-slate-500">Nothing new.</p>}</div>}</div>;
}
