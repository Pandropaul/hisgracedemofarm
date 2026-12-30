"use client";
import { useEffect, useState } from "react";
import { season, sky, skyName, weatherTips, type Forecast } from "@/lib/advice";
import { today } from "@/lib/calc";
import { forecast } from "@/lib/weather";
import Scene from "./Scene";
import { Card } from "./ui";
export default function Weather() {
  const [d, setD] = useState<Forecast>(), [err, setErr] = useState("");
  useEffect(() => { forecast().then(setD).catch(() => setErr("The forecast needs internet. The season plan below still works.")); }, []);
  const tips = d ? weatherTips(d) : [];
  return <>
    {!d ? <Card>{err || "Loading weather…"}</Card> : <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">{d.time.map((t, i) => { const k = sky(d.weather_code[i]); return <div key={t} className="overflow-hidden rounded-2xl bg-white text-center shadow-sm"><Scene kind={k} className="h-24 w-full" /><div className="p-3"><div className="text-sm font-medium">{i === 0 ? "Today" : new Date(t + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</div><div className="text-2xl font-bold">{Math.round(d.temperature_2m_max[i])}°C</div><div className="text-sm">{skyName[k]}</div><div className="text-xs text-slate-500">Low {Math.round(d.temperature_2m_min[i])}°C · Rain {d.precipitation_probability_max[i]}%</div></div></div>; })}</div>}
    {d && <Card title="What to do this week">{tips.length ? <ul className="space-y-2">{tips.map(t => <li key={t.title}><b>{t.icon} {t.title}.</b> {t.why}</li>)}</ul> : <p>Nothing unusual is forecast. Carry on with the season plan.</p>}</Card>}
    <h3 className="mb-2 text-lg font-semibold text-green-900">Season plan for the next months</h3>
    <div className="grid gap-3 md:grid-cols-3">{season(+today().slice(5, 7)).map(s => <div key={s.month} className="overflow-hidden rounded-2xl bg-white shadow-sm"><Scene kind={s.sky} className="h-28 w-full" /><div className="p-4"><b>{s.month}</b><p className="mb-2 text-sm text-slate-600">{s.name}</p><ul className="list-disc space-y-1 pl-5 text-sm">{s.jobs.map(j => <li key={j}>{j}</li>)}</ul></div></div>)}</div>
    <p className="mt-3 text-sm text-slate-500">The daily forecast is live, from Open-Meteo, for the Nsasa area. The season plan follows the usual rainfall pattern around Kampala, so check actual rains before planting.</p></>;
}
