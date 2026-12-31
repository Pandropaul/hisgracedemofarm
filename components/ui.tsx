"use client";
import { useAdder } from "./Adder";
import { isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
export type Me = { id: string; full_name: string; role: "owner" | "manager" | "storekeeper" | "staff"; active: boolean; job_title?: string | null; assigned?: string[] };
export const isBoss = (m: Me) => m.role === "owner" || m.role === "manager";
export type Dept = { id: number; name: string };
export type Product = { id: number; name: string; unit: string; unit_price: number; department_id: number; category?: string | null; cost_price?: number | null; code?: string | null; description?: string | null; active?: boolean };
export type Settings = { name?: string; address?: string; phone?: string; email?: string; tin?: string; footer?: string; logo?: string; background?: string; location?: { name: string; lat: number; lon: number; rain?: number[] }; idle?: number };
export const input = "w-full rounded-xl border border-green-900/20 bg-white px-3 py-2.5 outline-none focus:ring-4 focus:ring-yellow-300/60 read-only:bg-slate-100";
export const btn = "rounded-full bg-green-900 px-4 py-2 font-medium text-white transition hover:brightness-110 active:scale-95 disabled:opacity-50";
export const ghost = "whitespace-nowrap rounded-full border border-green-900/20 bg-white px-3 py-1.5 text-sm text-green-900 hover:bg-yellow-100";
export const Card = ({ children, title, action }: { children: ReactNode; title?: string; action?: ReactNode }) => (
  <section className="mb-4 rounded-2xl border border-green-900/10 bg-white p-4 shadow-sm">{(title || action) && <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-lg font-semibold text-green-900">{title}</h3>{action}</div>}{children}</section>);
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const nice = (d: string) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
/** says in plain words why a box was refused */
function problem(c: Control, label: string) {
  const v = c.validity, i = c as HTMLInputElement, name = label.replace(/ \*$/, "");
  if (v.badInput) return i.type === "date" ? "This date is not complete" : "Enter a number";
  if (v.valueMissing) return `${name} is required`;
  if (v.rangeUnderflow) return i.type === "date" ? `Choose ${nice(i.min)} or later` : `Must be ${i.min} or more`;
  if (v.rangeOverflow) return i.type === "date" ? `Choose ${nice(i.max)} or earlier` : `Must be ${i.max} or less`;
  if (v.tooShort) return `Use at least ${i.minLength} characters`;
  return v.typeMismatch ? "Check this email address" : "Check this";
}
function Holder({ label, error, wrap, children }: { label: string; error?: string; wrap: boolean; children: ReactNode }) {
  const [own, setOwn] = useState(""), box = useRef<HTMLDivElement>(null), msg = own || error;
  // clears itself as soon as the box is right, whichever way it was filled
  useEffect(() => { if (own && box.current?.querySelector<Control>("input,select,textarea")?.validity.valid) setOwn(""); });
  const look = (e: { target: EventTarget }) => { const c = e.target as Control; if (!c.validity) return; if (c.validity.valid) setOwn(""); else if (own || (c as HTMLInputElement).type === "date" && c.value) setOwn(problem(c, label)); };
  const body = <><span className={msg ? "font-semibold text-red-700" : ""}>{msg && <span aria-hidden="true">❗ </span>}{label}</span><div className="mt-1 text-base text-slate-900">{children}</div></>;
  return <div ref={box} data-label={label} data-bad={msg ? "" : undefined} onInvalidCapture={e => { e.preventDefault(); setOwn(problem(e.target as Control, label)); }} onInput={look} onBlur={look} className="block text-sm text-slate-600">
    {wrap ? <label>{body}</label> : body}{msg && <p role="alert" className="mt-1 text-sm font-semibold text-red-700">{msg}</p>}</div>;
}
export const Field = (p: { label: string; error?: string; children: ReactNode }) => <Holder wrap {...p} />;
/** like Field, for controls that hold their own label (dropdowns) */
export const Box = (p: { label: string; error?: string; children: ReactNode }) => <Holder wrap={false} {...p} />;
/** A date box whose calendar greys out days that do not apply. An older saved date may stay only while it is left alone. */
export function DateInput({ value, onChange, min, max, required, was, label }: { value: string; onChange: (v: string) => void; min?: string; max?: string; required?: boolean; was?: string; label?: string }) {
  const [open, setOpen] = useState(false), lock = open || !was || value !== was;
  return <input type="date" aria-label={label} required={required} className={input} value={value} min={lock ? min : undefined} max={lock ? max : undefined} onChange={e => onChange(e.target.value)}
    onPointerDown={() => setOpen(true)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={e => { try { e.currentTarget.showPicker(); } catch { /* the browser shows its own */ } }} />;
}
export const Stat = ({ label, value, tone = "" }: { label: string; value: ReactNode; tone?: "green" | "yellow" | "" }) => (
  <div className={`rounded-2xl p-4 shadow-sm ${tone === "green" ? "bg-green-900 text-white" : tone === "yellow" ? "bg-yellow-300" : "border border-green-900/10 bg-white"}`}><div className="text-sm opacity-80">{label}</div><div className="text-xl font-bold tabular-nums">{value}</div></div>);
export const Badge = ({ children, tone }: { children: ReactNode; tone: "red" | "amber" | "green" | "blue" }) => <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${{ red: "bg-red-100 text-red-800", amber: "bg-amber-100 text-amber-900", green: "bg-green-100 text-green-900", blue: "bg-blue-100 text-blue-900" }[tone]}`}>{children}</span>;
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onKeyDown={e => e.key === "Escape" && onClose()}>
    <div className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-3xl bg-white p-5 shadow-2xl"><div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-bold text-green-900">{title}</h3><button type="button" aria-label="Close" className={ghost} onClick={onClose}>✕</button></div>{children}</div></div>;
}
/** A real dropdown: opens a list on click, narrows as you type, and ends with + to add a new choice where it belongs. */
export function Combo({ value, onChange, options, label, required, strict, kind }: { value: string; onChange: (v: string) => void; options: string[]; label: string; required?: boolean; strict?: boolean; kind?: string }) {
  const [open, setOpen] = useState(false), [typed, setTyped] = useState<string | null>(null), box = useRef<HTMLInputElement>(null), adder = useAdder();
  const every = [...new Set([...options, ...(adder?.more(kind) ?? [])])], canAdd = adder ? adder.can(kind, strict) : !strict;
  const text = typed ?? value, shown = every.filter(o => typed == null || o.toLowerCase().includes(typed.trim().toLowerCase()));
  const exact = every.find(o => o.toLowerCase() === text.trim().toLowerCase());
  const pick = (v: string) => { onChange(v); setTyped(null); setOpen(false); };
  const close = () => { setOpen(false); if (typed != null) { if (exact) onChange(exact); else if (strict) onChange(""); setTyped(null); } };
  const add = () => { const t = exact ? "" : typed?.trim() ?? ""; setTyped(null); setOpen(false); if (adder) adder.open({ kind: kind ?? "", label, typed: t, done: onChange }); else if (t) onChange(t); };
  return <div className="relative">
    <input ref={box} role="combobox" aria-expanded={open} aria-label={label} autoComplete="off" className={`${input} pr-10`} required={required} placeholder={canAdd ? "Choose or add…" : "Choose…"} value={text}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={close}
      onChange={e => { setTyped(e.target.value); setOpen(true); if (!strict) onChange(e.target.value); }}
      onKeyDown={e => { if (e.key === "Escape") { setOpen(false); e.stopPropagation(); } if (e.key === "Enter" && open && typed != null && shown[0]) { e.preventDefault(); pick(exact ?? (strict ? shown[0] : text.trim())); } }} />
    <button type="button" tabIndex={-1} aria-label={`Show ${label} choices`} className="absolute right-1 top-1/2 -translate-y-1/2 px-2 py-1 text-green-900" onMouseDown={e => { e.preventDefault(); if (open) close(); else { box.current?.focus(); setOpen(true); } }}>▾</button>
    {open && <ul role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-green-900/20 bg-white pt-1 shadow-xl">
      {shown.map(o => <li key={o} role="option" aria-selected={o === value} className={`cursor-pointer px-3 py-2 hover:bg-yellow-100 ${o === value ? "bg-green-50 font-semibold" : ""}`} onMouseDown={e => { e.preventDefault(); pick(o); }}>{o}</li>)}
      {!shown.length && <li className="px-3 py-2 text-sm text-slate-500">{every.length ? "No match." : "Nothing here yet."}</li>}
      {canAdd && <li role="option" aria-selected={false} className="sticky bottom-0 cursor-pointer border-t border-green-900/15 bg-green-50 px-3 py-2.5 font-semibold text-green-900 hover:bg-yellow-200" onMouseDown={e => { e.preventDefault(); box.current?.blur(); add(); }}>＋ {adder?.text(kind, label) ?? "Add new"}{typed?.trim() && !exact ? `: ${typed.trim()}` : ""}</li>}
    </ul>}
  </div>;
}
export const textOf = (x: ReactNode): string => x == null || typeof x === "boolean" ? "" : Array.isArray(x) ? x.map(textOf).join(" ") : isValidElement(x) ? textOf((x.props as { children?: ReactNode }).children) : String(x);
const sortKey = (s: string) => { const v = s.replace(/^UGX\s*/, "").replace(/,/g, ""); return v !== "" && !isNaN(+v.replace("%", "")) ? +v.replace("%", "") : s.toLowerCase(); };
/** Every list in the app: search box, filter by any column, click a heading to sort, pages of 25. */
export function Table({ head, rows, empty = "Nothing recorded yet.", tools = true, full = false }: { head: string[]; rows: ReactNode[][]; empty?: string; tools?: boolean; full?: boolean }) {
  const [find, setFind] = useState(""), [col, setCol] = useState(-1), [val, setVal] = useState(""), [sort, setSort] = useState<[number, 1 | -1] | null>(null), [page, setPage] = useState(0);
  const text = useMemo(() => rows.map(r => r.map(textOf)), [rows]);
  const usable = head.map((h, i) => ({ h, i })).filter(x => x.h && x.h !== "Actions");
  const order = rows.map((_, i) => i).filter(i => text[i].join(" ").toLowerCase().includes(find.trim().toLowerCase()) && (col < 0 || !val || text[i][col] === val));
  if (sort) order.sort((a, b) => { const x = sortKey(text[a][sort[0]] ?? ""), y = sortKey(text[b][sort[0]] ?? ""); return (typeof x === typeof y ? (x < y ? -1 : x > y ? 1 : 0) : typeof x === "number" ? -1 : 1) * sort[1]; });
  const size = full ? 100000 : 25, pages = Math.max(1, Math.ceil(order.length / size)), at = Math.min(page, pages - 1), show = tools ? order.slice(at * size, at * size + size) : order;
  const bar = tools && rows.length > 0;
  return <div>
    {bar && <div className="mb-3 flex flex-wrap gap-2 print:hidden">
      <input type="search" aria-label="Search this list" placeholder="🔍 Search this list…" className={`${input} !w-56`} value={find} onChange={e => { setFind(e.target.value); setPage(0); }} />
      <select aria-label="Filter by column" className={`${input} !w-44`} value={col} onChange={e => { setCol(+e.target.value); setVal(""); setPage(0); }}><option value={-1}>Filter by…</option>{usable.map(x => <option key={x.i} value={x.i}>{x.h}</option>)}</select>
      {col >= 0 && <select aria-label="Filter value" className={`${input} !w-48`} value={val} onChange={e => { setVal(e.target.value); setPage(0); }}><option value="">All</option>{[...new Set(text.map(t => t[col]))].filter(Boolean).sort().map(v => <option key={v}>{v}</option>)}</select>}
      {(find || val || sort) && <button className={ghost} onClick={() => { setFind(""); setCol(-1); setVal(""); setSort(null); }}>Clear</button>}
    </div>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="bg-yellow-100">{head.map((h, i) => <th key={i} className={`whitespace-nowrap p-2 ${h === "Actions" ? "bg-yellow-100 md:sticky md:right-0" : ""}`} aria-sort={sort?.[0] === i ? (sort[1] === 1 ? "ascending" : "descending") : undefined}>{bar && h && h !== "Actions" ? <button className="font-semibold" onClick={() => setSort(sort?.[0] === i ? [i, sort[1] === 1 ? -1 : 1] : [i, 1])}>{h} <span className="text-slate-500 print:hidden">{sort?.[0] === i ? (sort[1] === 1 ? "▲" : "▼") : "↕"}</span></button> : h}</th>)}</tr></thead>
      <tbody>{show.map(i => <tr key={i} className="border-b border-slate-100">{rows[i].map((c, j) => <td key={j} className={`p-2 align-top ${/^(UGX |\d{4}-\d\d-\d\d$)/.test(text[i][j]) ? "whitespace-nowrap" : ""} ${head[j] === "Actions" ? "bg-white md:sticky md:right-0 md:shadow-[-8px_0_8px_-8px_rgba(0,0,0,.15)]" : ""}`}>{c}</td>)}</tr>)}</tbody></table></div>
    {!order.length && <p className="p-3 text-sm text-slate-500">{rows.length ? "Nothing matches your search." : empty}</p>}
    {bar && pages > 1 && <div className="mt-3 flex items-center gap-2 text-sm print:hidden"><button className={ghost} disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button>Page {at + 1} of {pages} ({order.length})<button className={ghost} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button></div>}
  </div>;
}
/** runs an action once, shows success or the database's error message */
export function useAction() {
  const [msg, setText] = useState(""), [busy, setBusy] = useState(false), [errors, setErrors] = useState<Record<string, string>>({}), [good, setGood] = useState(false);
  const setMsg = (m: string, fields: Record<string, string> = {}, ok = false) => { setText(m); setErrors(fields); setGood(ok); };
  const run = async (fn: () => Promise<unknown>, ok = "Saved.") => {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(ok, {}, true); return true; } catch (e) { setMsg((e as Error).message, (e as { fields?: Record<string, string> }).fields); return false; } finally { setBusy(false); }
  };
  return { msg, setMsg, errors, busy, run, note: msg ? (good ? <p role="status" className="mb-3 rounded-xl bg-green-100 px-4 py-2.5 text-sm font-medium text-green-900 ring-1 ring-green-300">✓ {msg}</p> : <p role="status" className="sticky top-2 z-40 mb-3 rounded-xl bg-red-600 px-4 py-3 font-semibold text-white shadow-lg"><span aria-hidden="true" className="mr-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white align-middle text-base font-black text-red-600">!</span>{msg}</p>) : null };
}
