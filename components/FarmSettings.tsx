"use client";
import { useState } from "react";
import { HOME, PLACES, season, type Place } from "@/lib/advice";
import { today } from "@/lib/calc";
import { shrink, toDataUrl } from "@/lib/image";
import { db, must } from "@/lib/supabase";
import { findPlaces, usualRain } from "@/lib/weather";
import { btn, Card, Field, ghost, input, useAction, type Settings } from "./ui";
/** logo and contact details printed on documents */
export default function FarmSettings({ settings, reload }: { settings: Settings; reload: () => Promise<void> }) {
  const [st, setSt] = useState<Settings>(() => { const { location: _l, idle: _i, ai: _a, ...rest } = settings; void _l; void _i; void _a; return rest; }), { busy, run, note } = useAction();
  const picture = (k: "logo" | "background", f?: File) => f && run(async () => { const b = await shrink(f, k === "logo" ? 400 : 1600, k === "logo" ? 0.9 : 0.6, k === "logo" ? "image/png" : "image/jpeg"); const url = await toDataUrl(b); setSt(x => ({ ...x, [k]: url })); }, "Picture ready. Press Save details to keep it.");
  return <>{note}<Card title="Logo and details used on every document"><form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); run(async () => { await must(db.from("app_settings").upsert({ id: 1, data: { ...settings, ...st } })); await reload(); }, "Details saved."); }}>
      {([["name", "Farm name"], ["address", "Address"], ["phone", "Phone"], ["email", "Email"], ["tin", "TIN"], ["footer", "Message at the bottom"]] as const).map(([k, l]) => <Field key={k} label={l}><input className={input} value={st[k] ?? ""} onChange={e => setSt({ ...st, [k]: e.target.value })} /></Field>)}
      {(["logo", "background"] as const).map(k => <div key={k}><Field label={k === "logo" ? "Logo" : "Background photo for the app"}><input type="file" accept="image/png,image/jpeg" className={input} onChange={e => picture(k, e.target.files?.[0])} /></Field><img src={st[k] || (k === "logo" ? "/icon-192.png" : "/farm-bg.svg")} alt="" className="mt-2 h-24 rounded-xl" />{st[k] && <button type="button" className={`${ghost} mt-2`} onClick={() => setSt({ ...st, [k]: "" })}>Use the original</button>}</div>)}
      <div><button className={btn} disabled={busy}>Save details</button></div></form></Card></>;
}
export function LocationSettings({ settings, reload }: { settings: Settings; reload: () => Promise<void> }) {
  const now = settings.location ?? HOME, [text, setText] = useState(""), [found, setFound] = useState<Place[] | null>(null), [pick, setPick] = useState<Place>(now), { busy, run, setMsg, note } = useAction();
  const search = (e: React.FormEvent) => { e.preventDefault(); run(async () => { const near = PLACES.filter(p => p.name.toLowerCase().includes(text.trim().toLowerCase())), more = await findPlaces(text.trim()).catch(() => [] as Place[]); setFound([...near, ...more.filter(m => !near.some(p => Math.abs(p.lat - m.lat) < 0.03 && Math.abs(p.lon - m.lon) < 0.03))]); }, ""); };
  const here = () => { if (!navigator.geolocation) return setMsg("This device cannot give its location."); setMsg("Finding this device…", {}, true); navigator.geolocation.getCurrentPosition(p => { setMsg("Found it. Give the place a name, then press Use this location.", {}, true); setPick({ name: "My farm", lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) }); }, () => setMsg("Location was not allowed. Search for the place instead.")); };
  const save = () => run(async () => { let rain: number[] | undefined, missing = false; try { rain = await usualRain(pick); } catch { missing = true; }
    await must(db.from("app_settings").upsert({ id: 1, data: { ...settings, location: { name: pick.name.trim() || "My farm", lat: pick.lat, lon: pick.lon, ...(rain ? { rain } : {}) } } })); await reload(); if (missing) throw new Error("Location saved. Its rainfall history could not be read, so the season plan uses the usual Ugandan pattern. Press Use this location again later."); }, "Location saved. The weather, season plan and suggestions now follow it.");
  const plan = season(+today().slice(5, 7), 1, now)[0];
  return <Card title="Farm location for weather and suggestions">{note}<p className="mb-3">Now using <b>{now.name}</b>. {plan.month} there: {plan.name.toLowerCase()}.</p>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Choose a place"><select className={input} value={PLACES.findIndex(p => p.lat === pick.lat && p.lon === pick.lon)} onChange={e => PLACES[+e.target.value] && setPick(PLACES[+e.target.value])}><option value={-1}>Another place</option>{PLACES.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}</select></Field>
      <form onSubmit={search} className="flex items-end gap-2"><div className="flex-1"><Field label="Or search any town or village"><input required minLength={2} className={input} value={text} onChange={e => setText(e.target.value)} /></Field></div><button className={ghost} disabled={busy}>🔍 Search</button></form></div>
    {found && <div className="mt-3 flex flex-wrap gap-2">{found.length ? found.map((p, i) => <button key={i} type="button" className={ghost} onClick={() => { setPick(p); setFound(null); }}>{p.name}</button>) : <p className="text-sm">Nothing found. Try the nearest town.</p>}</div>}
    <div className="mt-3 flex flex-wrap items-end gap-3"><div className="w-64"><Field label="Name shown in the app"><input className={input} value={pick.name} onChange={e => setPick({ ...pick, name: e.target.value })} /></Field></div><span className="pb-3 text-sm text-slate-500">{pick.lat}, {pick.lon}</span><button type="button" className={ghost} onClick={here}>📍 Use this device's location</button><button className={btn} disabled={busy} onClick={save}>Use this location</button></div></Card>;
}
export function SecuritySettings({ settings, reload }: { settings: Settings; reload: () => Promise<void> }) {
  const { run, note } = useAction();
  return <Card title="Automatic sign-out">{note}<div className="max-w-xs"><Field label="Sign out when nobody has used the app for"><select className={input} value={settings.idle ?? 5} onChange={e => { const idle = +e.target.value; run(async () => { await must(db.from("app_settings").upsert({ id: 1, data: { ...settings, idle } })); await reload(); }); }}>{[5, 10, 15, 30].map(m => <option key={m} value={m}>{m} minutes</option>)}</select></Field></div><p className="mt-2 text-sm text-slate-500">This applies to every user. A warning appears one minute before.</p></Card>;
}
