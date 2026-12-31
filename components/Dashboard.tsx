"use client";
import { useEffect, useState, type ReactNode } from "react";
import { all, db, insertOnce, must } from "@/lib/supabase";
import { farmTips, season, sky, skyName, taskTips, weatherTips, type Forecast, type Place, type Tip } from "@/lib/advice";
import { stageOf, animals, assetValue, days, departments, liabilities, of, owed, stock, today, totals, ugx, type Rec, type Tx } from "@/lib/calc";
import { forecast } from "@/lib/weather";
import Scene from "./Scene";
import { Badge, btn, Card, ghost, Stat, Table, useAction, type Dept } from "./ui";
const tone = { High: "red", Medium: "amber", Low: "blue" } as const;
export default function Dashboard({ depts, go, place }: { depts: Dept[]; go: (t: string) => void; place: Place }) {
  const [d, setD] = useState<{ tx: Tx[]; recs: Rec[] }>(), [w, setW] = useState<Forecast>();
  const { run, note, busy } = useAction();
  const load = async () => setD({ tx: await all<Tx>("transactions"), recs: await all<Rec>("records") });
  useEffect(() => { run(load, ""); }, []);
  useEffect(() => { setW(undefined); forecast(place).then(setW).catch(() => {}); }, [place.lat, place.lon]);
  if (!d) return note ?? <p>Loading…</p>;
  const now = today(), t = totals(d.tx), count = Object.entries(animals(d.recs, d.tx)).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...count.map(c => c[1]));
  const rank = { High: 0, Medium: 1, Low: 2 } as Record<string, number>;
  const tasks = d.recs.filter(r => r.form === "Task"), openTasks = tasks.filter(r => r.data.Status !== "Done").sort((a, b) => String(a.data["Due date"]).localeCompare(String(b.data["Due date"])) || rank[a.data.Priority] - rank[b.data.Priority]);
  const harvests = of(d.recs, "Harvest plan").filter(h => stageOf("Harvest plan", h) !== "Harvested").sort((a, b) => String(a["Expected harvest"]).localeCompare(String(b["Expected harvest"])));
  const next = harvests[0] ? days(now, String(harvests[0]["Expected harvest"])) : null;
  const tips: Tip[] = [...(w ? [...taskTips(d.recs, w), ...weatherTips(w)] : []), ...farmTips(d.recs, now, d.tx)], s = season(+now.slice(5, 7), 1, place)[0];
  for (const j of s.jobs) tips.push({ icon: "🌱", title: j, why: `${s.month} in ${place.name}: ${s.name.toLowerCase()}.`, priority: "Low" });
  const fresh = tips.filter(x => !openTasks.some(o => o.data.Title === x.title));
  const add = (x: Tip) => run(async () => { await insertOnce("records", { id: crypto.randomUUID(), form: "Task", data: { Title: x.title, Priority: x.priority, "Due date": now, Status: "To do", Notes: x.why, ...(x.dept ? { Department: x.dept } : {}) } }); await load(); }, "Task added.");
  const move = (x: Tip) => run(async () => { const r = d.recs.find(o => o.id === x.move!.id)!; await must(db.from("records").update({ data: { ...r.data, "Due date": x.move!.to } }).eq("id", r.id)); await load(); }, "Task moved.");
  const top = (label: string, value: ReactNode, foot: string, icon: string, tab: string) => <button onClick={() => go(tab)} className="rounded-3xl border border-white/60 bg-white/75 text-left shadow-lg backdrop-blur-md transition hover:bg-white/90"><div className="flex items-start justify-between p-4 pb-2"><div><div className="text-sm font-medium">{label}</div><div className="text-3xl font-bold tabular-nums">{value}</div></div><span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-xl shadow" aria-hidden="true">{icon}</span></div><div className="flex justify-between rounded-b-3xl bg-white/60 px-4 py-2 text-sm text-slate-700"><span>{foot}</span><span aria-hidden="true">›</span></div></button>;
  return (<>{note}
    <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {top("Urgent tasks", openTasks.filter(o => o.data.Priority === "High").length, `${openTasks.filter(o => o.data["Due date"] === now).length} due today`, "📋", "Tasks & harvest")}
      {top("Overdue tasks", openTasks.filter(o => String(o.data["Due date"]) < now).length, `${openTasks.length} open in total`, "⏰", "Tasks & harvest")}
      {top("Next harvest", next == null ? "–" : next < 0 ? "Overdue" : `${next} days`, harvests[0] ? `${harvests[0].Crop}, ${harvests[0].Field}` : "Add a harvest plan", "🌾", "Tasks & harvest")}
      {top("Workers", of(d.recs, "Staff register").filter(x => x.Status !== "Exited").length, "Staff register", "👥", "Payroll")}
    </div>
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat tone="green" label="Sales" value={ugx(t.sales)} /><Stat label="Income" value={ugx(t.income)} /><Stat label="Expenditure" value={ugx(t.expense)} /><Stat tone="green" label="Profit" value={ugx(t.profit)} />
      <Stat label="Assets (after depreciation)" value={ugx(of(d.recs, "Asset register").reduce((a, x) => a + assetValue(x), 0))} /><Stat label="Stock value" value={ugx(stock(d.recs).reduce((a, x) => a + x.value, 0))} /><Stat tone="yellow" label="Customers owe" value={ugx(owed(d.recs))} /><Stat label="Farm owes" value={ugx(liabilities(d.recs))} />
    </div>
    <div className="grid gap-x-4 xl:grid-cols-2">
      <Card title="Today's priority tasks" action={<button className={ghost} onClick={() => go("Tasks & harvest")}>View all ›</button>}>{openTasks.length ? <ul className="space-y-2">{openTasks.slice(0, 5).map(o => <li key={o.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3"><div><b>{o.data.Title}</b><div className="text-sm text-slate-600">{o.data["Due date"]}{String(o.data["Due date"]) < now ? " (overdue)" : ""}{o.data["Assigned to"] ? ` · ${o.data["Assigned to"]}` : ""}</div></div><Badge tone={tone[o.data.Priority as keyof typeof tone] ?? "blue"}>{o.data.Priority}</Badge></li>)}</ul> : <p className="text-sm text-slate-500">No open tasks. Add one, or pick a suggestion.</p>}</Card>
      <Card title="Smart suggestions" action={<button className={ghost} onClick={() => go("Weather")}>Season plan ›</button>}><ul className="space-y-2">{fresh.slice(0, 5).map(x => <li key={x.title + x.why} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3"><span className="text-2xl" aria-hidden="true">{x.icon}</span><div className="flex-1"><b>{x.title}</b><div className="text-sm text-slate-600">{x.why}</div></div>{x.move ? <button disabled={busy} className={ghost} onClick={() => move(x)}>Move it</button> : !x.title.startsWith("Wait to do") && <button disabled={busy} className={ghost} onClick={() => add(x)}>Add task ＋</button>}</li>)}</ul></Card>
      <Card title="Worker task status" action={<button className={ghost} onClick={() => go("Tasks & harvest")}>View all ›</button>}><Table tools={false} empty="Assign a task to a worker to see it here." head={["Worker", "Task", "Status", "Due"]} rows={[...tasks].filter(o => o.data["Assigned to"]).sort((a, b) => String(b.data.Updated ?? b.created_at).localeCompare(String(a.data.Updated ?? a.created_at))).slice(0, 6).map(o => [o.data["Assigned to"], o.data.Title, <Badge key="s" tone={o.data.Status === "Done" ? "green" : o.data.Status === "In progress" ? "blue" : "amber"}>{o.data.Status}</Badge>, o.data["Due date"]])} /></Card>
      <Card title="Harvest countdown" action={<button className={ghost} onClick={() => go("Tasks & harvest")}>Harvest plans ›</button>}>{harvests.length ? harvests.slice(0, 4).map((h, i) => { const from = String(h["Planted date"]), to = String(h["Expected harvest"]), left = days(now, to), pct = Math.min(100, Math.max(2, (days(from, now) / Math.max(1, days(from, to))) * 100)); return <div key={i} className="mb-3 rounded-2xl bg-slate-50 p-3"><div className="flex justify-between"><b>{h.Crop} · {h.Field}</b><span className="text-sm">{left < 0 ? `${-left} days late` : `${left} days left`}</span></div><div className="my-2 h-2.5 rounded-full bg-slate-200"><div className="h-full rounded-full bg-gradient-to-r from-green-600 to-yellow-300" style={{ width: `${pct}%` }} /></div><div className="text-sm text-slate-600">Crop health: {h["Crop health"] || "not recorded"}</div></div>; }) : <p className="text-sm text-slate-500">Add a harvest plan under Tasks & harvest.</p>}</Card>
    </div>
    {w && <Card title={`Weather today, ${place.name}`} action={<button className={ghost} onClick={() => go("Weather")}>7 days ›</button>}><div className="flex items-center gap-4"><Scene kind={sky(w.weather_code[0])} className="h-20 w-36 rounded-2xl" /><div><b className="text-2xl">{Math.round(w.temperature_2m_max[0])}°C</b><div>{skyName[sky(w.weather_code[0])]}, {w.precipitation_probability_max[0]}% chance of rain</div></div></div></Card>}
    <Card title="Birds, animals and plants">{count.length ? count.map(([name, v]) => <div key={name} className="my-1 flex items-center gap-2 text-sm"><span className="w-32 shrink-0">{name}</span><i className="h-4 min-w-1 rounded bg-green-800" style={{ width: `${(v / max) * 60}%` }} /><b>{v.toLocaleString()}</b></div>) : <p className="text-sm text-slate-500">Add them under Livestock & plants or Poultry.</p>}</Card>
    <Card title="Departments (all records to date)"><Table head={["Department", "Income", "Expenditure", "Profit"]} rows={departments(d.tx, of(d.recs, "Internal transfer"), depts).map(x => [x.name, ugx(x.income), ugx(x.expense), <b key="p" className={x.profit < 0 ? "text-red-700" : "text-green-800"}>{ugx(x.profit)}</b>])} /></Card>
    <button className={btn} onClick={() => go("Entries")}>＋ New entry</button>
  </>);
}
