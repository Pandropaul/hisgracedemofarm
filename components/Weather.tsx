"use client";
import { useEffect, useState } from "react";
type Day = { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[] };
export default function Weather() {
  const [d, setD] = useState<Day>(), [err, setErr] = useState("");
  useEffect(() => { fetch("https://api.open-meteo.com/v1/forecast?latitude=0.397&longitude=32.69&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Africa%2FKampala").then(r => r.json()).then(j => setD(j.daily)).catch(() => setErr("Weather needs internet.")); }, []);
  if (!d) return <p>{err || "Loading weather…"}</p>;
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{d.time.map((t, i) => <div key={t} className="rounded-2xl bg-white p-4 text-center shadow-sm"><div>{t}</div><div className="text-2xl font-bold">{Math.round(d.temperature_2m_max[i])}°C</div><div className="text-sm text-slate-500">Low {Math.round(d.temperature_2m_min[i])}°C · Rain {d.precipitation_probability_max[i]}%</div></div>)}</div>;
}
