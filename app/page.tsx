"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { PAGES } from "@/lib/forms";
import Auth from "@/components/Auth";
import Dashboard from "@/components/Dashboard";
import Entries from "@/components/Entries";
import Registers from "@/components/Registers";
import Reports from "@/components/Reports";
import Weather from "@/components/Weather";
import { Approvals, Audit, Password, Prices, Users } from "@/components/Admin";
import type { Dept, Me, Product } from "@/components/ui";
const ICONS: Record<string, string> = { Dashboard: "🏡", Entries: "💰", "Broiler batches": "🐔", "Livestock & plants": "🐄", "Animal health": "🐐", "Stock & transfers": "🌽", Assets: "🚜", Payroll: "💵", "Farm registers": "📒", Weather: "⛅", Reports: "📊", Approvals: "✅", Prices: "🏷️", Users: "👥", Audit: "🔍", Password: "🔑" };
const OWNER_ONLY = ["Reports", "Approvals", "Prices", "Users", "Audit"], STAFF = ["Entries", "Animal health", "Stock & transfers", "Weather", "Password"];
export default function Page() {
  const [state, setState] = useState<"loading" | "out" | "in" | "recovery">("loading"), [me, setMe] = useState<Me>(), [notice, setNotice] = useState("");
  const [tab, setTab] = useState("Dashboard"), [depts, setDepts] = useState<Dept[]>([]), [products, setProducts] = useState<Product[]>([]);
  const cached = <T,>(k: string, v?: T): T => { if (v) localStorage.setItem(k, JSON.stringify(v)); return v ?? JSON.parse(localStorage.getItem(k) || "null"); };
  const reload = async () => {
    const d = await db.from("departments").select("*").order("name"), p = await db.from("products").select("*").order("name");
    setDepts(cached("departments", d.data as Dept[]) ?? []); setProducts(cached("products", p.data as Product[]) ?? []);
  };
  const start = async () => {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return setState("out");
    const r = await db.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
    const profile: Me | null = r.data ?? (r.error ? cached<Me>("me") : null);
    if (!profile?.active || profile.id !== session.user.id) {
      await db.auth.signOut(); setNotice(r.error ? "Could not read your account: " + r.error.message : "Account not active. Ask the owner."); return setState("out");
    }
    cached("me", profile); setMe(profile); await reload(); setNotice(""); setState("in");
  };
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (location.hash.includes("type=recovery")) setState("recovery"); else start();
  }, []);
  if (state === "loading") return <p className="p-8 text-center">Loading…</p>;
  if (state !== "in" || !me) return <Auth recovery={state === "recovery"} notice={notice} onDone={start} />;
  const tabs = Object.keys(ICONS).filter(t => me.role === "owner" || (me.role === "manager" ? !OWNER_ONLY.includes(t) : STAFF.includes(t)));
  const view = tabs.includes(tab) ? tab : tabs[0];
  const signOut = async () => { if (navigator.onLine) await must(db.rpc("log_access", { event: "SIGN OUT" })).catch(() => {}); await db.auth.signOut(); localStorage.removeItem("me"); setMe(undefined); setTab("Dashboard"); setState("out"); };
  return (<div className="min-h-screen md:flex">
    <nav className="flex flex-wrap gap-1 bg-green-900 p-3 text-white md:w-60 md:shrink-0 md:flex-col md:flex-nowrap print:hidden">
      <img src="/icon-192.png" alt="" className="mx-auto mb-2 hidden h-24 rounded-2xl bg-white p-1 md:block" />
      {tabs.map(t => <button key={t} onClick={() => setTab(t)} aria-current={t === view} className={`rounded-xl px-3 py-2 text-left ${t === view ? "bg-yellow-300 font-semibold text-slate-900" : "hover:bg-white/10"}`}>{ICONS[t]} {t}</button>)}
      <button onClick={signOut} className="rounded-xl px-3 py-2 text-left hover:bg-white/10">🚪 Log out</button>
    </nav>
    <main className="min-w-0 flex-1 p-4 md:p-6">
      <header className="mb-4 border-b-4 border-yellow-300 pb-3 text-center text-2xl font-extrabold text-green-900 md:text-4xl">HIS GRACE NSASA DEMO FARM</header>
      <h2 className="mb-3 text-xl font-bold text-green-900">{view}</h2>
      {view === "Dashboard" && <Dashboard depts={depts} />}
      {view === "Entries" && <Entries me={me} depts={depts} products={products} />}
      {PAGES[view] && <Registers key={view} page={view} me={me} depts={depts} />}
      {view === "Weather" && <Weather />}{view === "Reports" && <Reports depts={depts} />}
      {view === "Approvals" && <Approvals />}{view === "Prices" && <Prices depts={depts} products={products} reload={reload} />}
      {view === "Users" && <Users me={me} />}{view === "Audit" && <Audit />}{view === "Password" && <Password />}
    </main>
  </div>);
}
