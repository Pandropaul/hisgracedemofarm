"use client";
import { useEffect, useState } from "react";
import { all, db, must } from "@/lib/supabase";
import { season, sky, skyName, taskTips, weatherTips, type Forecast, type Place, type Tip } from "@/lib/advice";
import { today, type Rec } from "@/lib/calc";
import { forecast } from "@/lib/weather";
import Scene from "./Scene";
import { canForm } from "@/lib/access";
import { Card, ghost, isBoss, useAction, type Me } from "./ui";
export default function Weather({ place, me, go }: { place: Place; me: Me; go: (t: string) => void }) {
  const [d, setD] = useState<Forecast>(), [err, setErr] = useState(""), [recs, setRecs] = useState<Rec[]>([]), { run, busy, note } = useAction(), boss = isBoss(me) && canForm(me, "Task");
  const load = async () => setRecs(await all<Rec>("records"));
  useEffect(() => { load().catch(() => {}); }, []);
  useEffect(() => { setD(undefined); setErr(""); forecast(place).then(setD).catch(() => setErr("The forecast needs internet. The season plan below still works.")); }, [place.lat, place.lon]);
  const open = recs.filter(r => r.form === "Task" && r.data.Status !== "Done").map(r => r.data.Title);
  const add = (t: Pick<Tip, "title" | "why" | "priority" | "dept">, due = today()) => run(async () => { await must(db.from("records").insert({ form: "Task", data: { Title: t.title, Priority: t.priority, "Due date": due, Status: "To do", Notes: t.why, ...(t.dept ? { Department: t.dept } : {}) } })); await load(); }, "Task added.");
  const move = (t: Tip) => run(async () => { const r = recs.find(x => x.id === t.move!.id)!; await must(db.from("records").update({ data: { ...r.data, "Due date": t.move!.to } }).eq("id", r.id)); await load(); }, "Task moved.");
  const adder = (t: Pick<Tip, "title" | "why" | "priority" | "dept">, due?: string) => boss && (open.includes(t.title) ? <span className="text-xs text-green-800">✓ Added</span> : <button disabled={busy} className={ghost} onClick={() => add(t, due)}>Add task ＋</button>);
  const monthStart = (i: number) => { const [y, m] = today().split("-").map(Number), k = m - 1 + i; return `${y + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-01`; };
  const plan = season(+today().slice(5, 7), 3, place), top = Math.max(1, ...(place.rain ?? []));
  const tips = d ? [...taskTips(recs, d), ...weatherTips(d)] : [];
  return <>
    <div className="mb-3 flex w-fit flex-wrap items-center gap-2 rounded-full bg-white/85 px-4 py-1.5"><b>📍 {place.name}</b>{me.role === "owner" && <button className="text-sm text-green-900 underline" onClick={() => go("Settings")}>Change location</button>}</div>{note}
    {!d ? <Card>{err || "Loading weather…"}</Card> : <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">{d.time.map((t, i) => { const k = sky(d.weather_code[i]); return <div key={t} className="overflow-hidden rounded-2xl bg-white text-center shadow-sm"><Scene kind={k} className="h-24 w-full" /><div className="p-3"><div className="text-sm font-medium">{i === 0 ? "Today" : new Date(t + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</div><div className="text-2xl font-bold">{Math.round(d.temperature_2m_max[i])}°C</div><div className="text-sm">{skyName[k]}</div><div className="text-xs text-slate-500">Low {Math.round(d.temperature_2m_min[i])}°C · Rain {d.precipitation_probability_max[i]}%</div></div></div>; })}</div>}
    {d && <Card title="What to do this week">{tips.length ? <ul className="space-y-2">{tips.map(t => <li key={t.title} className="flex items-center justify-between gap-3"><span><b>{t.icon} {t.title}.</b> {t.why}</span>{t.move ? boss && <button disabled={busy} className={ghost} onClick={() => move(t)}>Move it</button> : !t.title.startsWith("Wait to do") && adder(t)}</li>)}</ul> : <p>Nothing unusual is forecast. Carry on with the season plan.</p>}</Card>}
    <h3 className="mb-2 text-lg font-semibold text-green-900">Season plan for the next months</h3>
    <div className="grid gap-3 md:grid-cols-3">{plan.map((s, i) => <div key={s.month} className="overflow-hidden rounded-2xl bg-white shadow-sm"><Scene kind={s.sky} className="h-28 w-full" /><div className="p-4"><b>{s.month}</b><p className="mb-2 text-sm text-slate-600">{s.name}{s.rain != null ? `, usually about ${s.rain} mm of rain` : ""}</p><ul className="space-y-2 text-sm">{s.jobs.map(j => <li key={j} className="flex items-center justify-between gap-2">{j}{adder({ title: j, why: `${s.month} in ${place.name}: ${s.name.toLowerCase()}.`, priority: "Low" }, i ? monthStart(i) : undefined)}</li>)}</ul></div></div>)}</div>
    {place.rain && <div className="mt-4"><Card title={`Usual rain in ${place.name} (mm a month)`}><div className="flex h-40 items-end gap-1" role="img" aria-label={place.rain.map((r, i) => `${"Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec".split(",")[i]} ${r}`).join(", ")}>{place.rain.map((r, i) => <div key={i} className="flex flex-1 flex-col items-center justify-end text-xs">{r}<div className="w-full rounded-t bg-green-800" style={{ height: `${(r / top) * 100}px` }} />{"JFMAMJJASOND"[i]}</div>)}</div></Card></div>}
    <p className="mt-3 text-sm text-slate-500">The forecast is live from Open-Meteo. {place.rain ? "The season plan uses this place's rainfall over the last five years" : "The season plan follows the usual Ugandan rainfall pattern"}, so check the actual rains before planting.</p></>;
}
