"use client";
import { useEffect, useState } from "react";
import { arrived, db } from "@/lib/supabase";
import { PAGES } from "@/lib/forms";
import Auth from "@/components/Auth";
import Dashboard from "@/components/Dashboard";
import Adder from "@/components/Adder";
import FarmSettings, { LocationSettings, SecuritySettings } from "@/components/FarmSettings";
import Idle from "@/components/Idle";
import { endSession, idleFor, touch } from "@/lib/session";
import Bell from "@/components/Bell";
import Documents from "@/components/Documents";
import Entries, { type Sale } from "@/components/Entries";
import { HOME, sky, skyName, type Forecast } from "@/lib/advice";
import { forecast } from "@/lib/weather";
import Registers from "@/components/Registers";
import Reports from "@/components/Reports";
import Weather from "@/components/Weather";
import { Approvals, Audit, Corrections, Password, Prices } from "@/components/Admin";
import Users from "@/components/Users";
import Trash from "@/components/Trash";
import Transfer from "@/components/Transfer";
import AiAccess from "@/components/AiAccess";
import { can, canTab, combine, type Role } from "@/lib/access";
import type { Dept, Me, Product, Settings } from "@/components/ui";
const ICONS: Record<string, string> = { Dashboard: "🏡", Entries: "💰", "Tasks & harvest": "📋", Poultry: "🐔", "Livestock & plants": "🐄", "Animal health": "🐐", "Stock & transfers": "🌽", Assets: "🚜", Payroll: "💵", "Customers & registers": "📒", Documents: "🧾", Weather: "⛅", Reports: "📊", Approvals: "✅", "Import & export": "🔁", Trash: "🗑️", Prices: "🏷️", Users: "👥", Audit: "🔍", Settings: "⚙️", Password: "🔑" };
export default function Page() {
  const [state, setState] = useState<"loading" | "out" | "in" | "recovery">("loading"), [me, setMe] = useState<Me>(), [notice, setNotice] = useState("");
  const [tab, setTab] = useState("Dashboard"), [depts, setDepts] = useState<Dept[]>([]), [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Settings>({ name: "HIS GRACE NSASA DEMO FARM" }), [sale, setSale] = useState<Sale | null>(null), [wx, setWx] = useState<Forecast>(), [oldDb, setOldDb] = useState(false);
  const cached = <T,>(k: string, v?: T): T => { if (v) localStorage.setItem(k, JSON.stringify(v)); return v ?? JSON.parse(localStorage.getItem(k) || "null"); };
  const reload = async () => {
    const d = await db.from("departments").select("*").order("name"), p = await db.from("products").select("*").order("name");
    setDepts(cached("departments", d.data as Dept[]) ?? []); setProducts(cached("products", p.data as Product[]) ?? []);
    const s = await db.from("app_settings").select("data").eq("id", 1).maybeSingle(); const kept = cached<Settings>("settings", s.data?.data); if (kept) setSettings(kept);
  };
  const TIMED = "You were signed out because the app was not used for a while. Please sign in again.";
  const leave = async (event: string, why = "") => { await endSession(event); setMe(undefined); setTab("Dashboard"); setSale(null); setNotice(why); setState("out"); };
  const place = settings.location ?? HOME;
  const start = async () => {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return setState("out");
    if (idleFor() > (cached<Settings>("settings")?.idle ?? 5) * 60000) return leave("TIMED OUT", TIMED);
    const r = await db.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
    let profile: Me | null = r.data ?? (r.error ? cached<Me>("me") : null);
    if (r.data?.role_ids && r.data.role !== "owner") { const x = await db.from("roles").select("base,allow").in("id", r.data.role_ids); profile = { ...r.data, ...combine((x.data ?? []) as Role[]) } as Me; }
    if (!profile?.active || profile.id !== session.user.id) {
      await db.auth.signOut(); setNotice(r.error ? "Could not read your account: " + r.error.message : "Account not active. Ask the owner."); return setState("out");
    }
    cached("me", profile); setMe(profile); await reload(); setNotice(""); setState("in"); if (navigator.onLine) db.rpc("rules_version").then(r => setOldDb(r.error?.code === "PGRST202" || (!r.error && r.data < 11)));
  };
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (arrived.includes("type=recovery")) setState("recovery");
    else if (/error_code=|error=access_denied/.test(arrived)) { history.replaceState(null, "", "/"); setNotice("This reset link has expired or was already used. Type your email and press Forgot password for a new one, or ask the owner to set a new password for you."); setState("out"); }
    else start();
    // signing out in one tab signs out the others
    const { data } = db.auth.onAuthStateChange(e => { if (e === "SIGNED_OUT") setState(s => s === "in" ? "out" : s); });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (state !== "in") return; setWx(undefined); forecast(place).then(setWx).catch(() => {}); }, [state, place.lat, place.lon]);
  if (state === "loading") return <p className="p-8 text-center">Loading…</p>;
  if (state !== "in" || !me) return <Auth recovery={state === "recovery"} notice={notice} onDone={() => { touch(); start(); }} />;
  const tabs = Object.keys(ICONS).filter(t => canTab(me, t));
  const view = tabs.includes(tab) ? tab : tabs[0];
  const signOut = () => leave("SIGN OUT");
  const go = (t: string) => { setTab(t); setSale(null); scrollTo(0, 0); };
  const bg = settings.background || "/farm-bg.svg";
  return (<Adder me={me} depts={depts} products={products} reload={reload}><Idle minutes={settings.idle ?? 5} onTimeout={() => leave("TIMED OUT", TIMED)} /><div className="min-h-screen md:flex">
    <nav className="flex gap-1 overflow-x-auto bg-green-950 p-3 text-white md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:flex-col md:overflow-y-auto print:hidden">
      <img src={settings.logo || "/icon-192.png"} alt="" className="mx-auto mb-2 hidden h-20 rounded-2xl bg-white p-1 md:block" />
      {tabs.map(t => <button key={t} onClick={() => go(t)} aria-current={t === view} className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-left ${t === view ? "bg-yellow-300 font-semibold text-slate-900" : "hover:bg-white/10"}`}>{ICONS[t]} {t}</button>)}
      <button onClick={signOut} className="shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-left hover:bg-white/10">🚪 Log out</button>
    </nav>
    <main className="relative min-w-0 flex-1 p-4 md:p-6">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[430px] bg-cover bg-center print:hidden" style={{ backgroundImage: `linear-gradient(to bottom, rgba(247,250,245,0) 55%, #f7faf5), url("${bg}")` }} />
      <div className="relative">
        <div className="mb-2 flex items-center justify-end gap-2 print:hidden">
          {wx && <button onClick={() => go("Weather")} className="h-11 rounded-full bg-white/85 px-4 text-sm font-medium shadow" title={skyName[sky(wx.weather_code[0])]}>{{ sun: "☀️", cloud: "⛅", rain: "🌧️", storm: "⛈️" }[sky(wx.weather_code[0])]} {Math.round(wx.temperature_2m_max[0])}°C</button>}
          <Bell me={me} go={go} />
          <span className="flex h-11 items-center gap-2 rounded-full bg-white/85 pl-1 pr-4 text-sm shadow"><b className="flex h-9 w-9 items-center justify-center rounded-full bg-green-900 text-white">{me.full_name[0]?.toUpperCase()}</b><span className="max-w-32 truncate">{me.full_name}</span></span>
        </div>
        <header className="mx-auto mb-5 w-fit rounded-3xl bg-white/85 px-6 py-3 text-center text-2xl font-extrabold text-green-900 shadow-lg backdrop-blur md:text-4xl print:hidden">{settings.name || "HIS GRACE NSASA DEMO FARM"}</header>
        <h2 className="mb-3 w-fit rounded-full bg-white/85 px-4 py-1 text-xl font-bold text-green-900 print:hidden">{view}</h2>
        {oldDb && <p role="alert" className="mb-3 rounded-xl bg-red-100 px-4 py-3 font-medium text-red-900">The database is behind this version of the app, so saving may fail. The owner must run hisgrace_update_5.sql in Supabase, then reload.</p>}
        {view === "Dashboard" && <Dashboard depts={depts} go={go} place={place} />}
        {view === "Entries" && <Entries me={me} depts={depts} products={products} reload={reload} onReceipt={x => { setTab("Documents"); setSale(x); scrollTo(0, 0); }} />}
        {PAGES[view] && <Registers key={view} page={view} me={me} depts={depts} products={products} />}
        {view === "Documents" && <Documents key={sale ? JSON.stringify(sale) : "d"} me={me} products={products} settings={settings} reload={reload} sale={sale} />}
        {view === "Weather" && <Weather place={place} me={me} go={go} />}{view === "Reports" && <Reports depts={depts} products={products} settings={settings} />}
        {view === "Approvals" && <><Corrections me={me} />{can(me, "Approvals") && me.role === "owner" && <Approvals depts={depts} />}</>}{view === "Prices" && <Prices me={me} depts={depts} products={products} reload={reload} />}
        {view === "Users" && <Users me={me} />}{view === "Audit" && <Audit depts={depts} products={products} />}{view === "Trash" && <Trash />}{view === "Import & export" && <Transfer me={me} depts={depts} products={products} reload={reload} />}{view === "Settings" && <><LocationSettings settings={settings} reload={reload} /><SecuritySettings settings={settings} reload={reload} /><AiAccess settings={settings} reload={reload} /><FarmSettings settings={settings} reload={reload} /></>}{view === "Password" && <Password />}
      </div>
    </main>
  </div></Adder>);
}
