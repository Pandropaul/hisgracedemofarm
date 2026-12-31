"use client";
import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/supabase";
import { ugx, n } from "@/lib/calc";
import { can } from "@/lib/access";
import { story, type Log } from "@/lib/audit";
import type { Me } from "./ui";
type Note = { id: string; at: string; text: string; tab?: string };
export default function Bell({ me, go }: { me: Me; go: (t: string) => void }) {
  const [list, setList] = useState<Note[]>([]), [open, setOpen] = useState(false), [seen, setSeen] = useState(""), box = useRef<HTMLDivElement>(null), key = "seen-" + me.id;
  const load = async () => {
    if (can(me, "Audit")) {
      const [log, people, depts, products, roles] = await Promise.all([db.from("audit_log").select("*").order("id", { ascending: false }).limit(60), db.from("profiles").select("id,full_name"), db.from("departments").select("id,name"), db.from("products").select("id,name"), db.from("roles").select("id,name")]);
      const pairs = (l: { id: string | number; full_name?: string; name?: string }[] | null) => Object.fromEntries((l ?? []).map(p => [String(p.id), p.full_name ?? p.name ?? ""]));
      setList(story((log.data ?? []) as Log[], { people: pairs(people.data), depts: pairs(depts.data), products: pairs(products.data), roles: pairs(roles.data) }).slice(0, 30).map(x => ({ id: String(x.id), at: x.at, text: `${x.who}: ${x.text}`, tab: x.tab ?? "Audit" })));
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
