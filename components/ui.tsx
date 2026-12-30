"use client";
import { useState, type ReactNode } from "react";
export type Me = { id: string; full_name: string; role: "owner" | "manager" | "staff"; active: boolean };
export type Dept = { id: number; name: string };
export type Product = { id: number; name: string; unit: string; unit_price: number; department_id: number };
export const input = "w-full rounded-xl border border-green-900/20 bg-white px-3 py-2.5 outline-none focus:ring-4 focus:ring-yellow-300/60 read-only:bg-slate-100";
export const btn = "rounded-full bg-green-900 px-4 py-2 font-medium text-white transition hover:brightness-110 active:scale-95 disabled:opacity-50";
export const ghost = "rounded-full border border-green-900/20 bg-white px-3 py-1.5 text-sm text-green-900 hover:bg-yellow-100";
export const Card = ({ children, title }: { children: ReactNode; title?: string }) => (
  <section className="mb-4 rounded-2xl border border-green-900/10 bg-white p-4 shadow-sm">{title && <h3 className="mb-3 text-lg font-semibold text-green-900">{title}</h3>}{children}</section>);
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="block text-sm text-slate-600">{label}<div className="mt-1 text-base text-slate-900">{children}</div></label>;
export const Table = ({ head, rows, empty = "Nothing recorded yet." }: { head: string[]; rows: ReactNode[][]; empty?: string }) => (
  <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="bg-yellow-100">{head.map((h, i) => <th key={i} className="whitespace-nowrap p-2">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100">{r.map((c, j) => <td key={j} className="p-2 align-top">{c}</td>)}</tr>)}</tbody></table>
    {!rows.length && <p className="p-3 text-sm text-slate-500">{empty}</p>}</div>);
export const Stat = ({ label, value, tone = "" }: { label: string; value: ReactNode; tone?: "green" | "yellow" | "" }) => (
  <div className={`rounded-2xl p-4 shadow-sm ${tone === "green" ? "bg-green-900 text-white" : tone === "yellow" ? "bg-yellow-300" : "border border-green-900/10 bg-white"}`}><div className="text-sm opacity-80">{label}</div><div className="text-xl font-bold tabular-nums">{value}</div></div>);
/** runs an action once, shows success or the database's error message */
export function useAction() {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok = "Saved.") => {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(ok); return true; } catch (e) { setMsg((e as Error).message); return false; } finally { setBusy(false); }
  };
  return { msg, setMsg, busy, run, note: msg ? <p role="status" className="mb-3 rounded-xl bg-yellow-100 px-3 py-2 text-sm">{msg}</p> : null };
}
