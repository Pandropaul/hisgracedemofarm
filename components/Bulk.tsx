"use client";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { db } from "@/lib/supabase";
import { cellOf, check, columns, ENTRIES, fixed, isBlank, PRODUCTS, shows, starting, title, type Col, type Ctx, type Row } from "@/lib/bulk";
import { touch } from "@/lib/session";
import { Act, btn, ghost, mini } from "./ui";
export type Line = { id: string; v: Row; errors?: Record<string, string>; msg?: string };
const line = (form: string): Line => ({ id: crypto.randomUUID(), v: starting(form) }), SHOW = 30;
const table = (form: string) => form === ENTRIES ? "transactions" : form === PRODUCTS ? "products" : "records";
const plain = (m: string) => /row-level security/.test(m) ? "Your role cannot save this" : /products_name/.test(m) ? "This product already exists" : m;
/** A small spreadsheet for one form. Rows that are right are saved; the others stay, with the wrong cells in red. */
export default function Bulk({ form, ctx, choices, start, onSaved }: { form: string; ctx: Ctx; choices: (c: Col) => string[]; start?: Line[]; onSaved: (count: number, left: number) => void }) {
  const cols = useMemo(() => columns(form), [form]), test = (l: Line): Line => { const { errors } = check(form, l.v, ctx); return { ...l, errors, msg: Object.keys(errors).length ? Object.values(errors)[0] : undefined }; }, bad = (l: Line) => !!l.msg;
  const [rows, setRows] = useState<Line[]>(() => start ? start.map(test).sort((a, b) => +bad(b) - +bad(a)) : Array.from({ length: 5 }, () => line(form))), [busy, setBusy] = useState(""), [note, setNote] = useState(""), box = useRef<HTMLDivElement>(null), stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const lists = useMemo(() => Object.fromEntries(cols.map(c => [c.name, choices(c)])), [cols, choices]), filled = rows.filter(r => !isBlank(form, r.v)), wrong = rows.filter(bad).length;
  const set = (id: string, k: string, x: string) => setRows(rs => rs.map(r => r.id !== id ? r : { ...r, v: { ...r.v, [k]: x }, errors: { ...r.errors, [k]: "" }, msg: undefined }));
  const paste = (e: React.ClipboardEvent, at: number, c: number) => { const text = e.clipboardData.getData("text"); if (!/[\t\n]/.test(text.trim())) return; e.preventDefault(); const grid = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map(l => l.split("\t"));
    setRows(rs => { const out = [...rs]; grid.forEach((cells, i) => { const l = out[at + i] ?? line(form), v = { ...l.v }; cells.forEach((x, j) => { if (cols[c + j]) v[cols[c + j].name] = x.trim(); }); out[at + i] = { ...l, v, errors: {}, msg: undefined }; }); return out; }); };
  const down = (k: string) => setRows(rs => { const first = rs.find(r => r.v[k])?.v[k]; return first ? rs.map(r => r.v[k] && r.v[k] !== starting(form)[k] ? r : { ...r, v: { ...r.v, [k]: first } }) : rs; });
  const save = async () => {
    const ready: { l: Line; row: Record<string, unknown> }[] = [], failed: Line[] = []; for (const l of filled) { const r = check(form, l.v, ctx); if (r.row) ready.push({ l, row: form === PRODUCTS ? r.row : { ...r.row, id: l.id } }); else failed.push(test(l)); }
    if (!ready.length && !failed.length) return setNote("Fill in at least one row."); let done = 0; const send = (x: Record<string, unknown>[]) => db.from(table(form)).insert(x);
    for (let i = 0; i < ready.length && !stop.current; i += 25) { const part = ready.slice(i, i + 25); setBusy(`Saving ${Math.min(i + part.length, ready.length)} of ${ready.length}…`); touch();
      const whole = await send(part.map(p => p.row)); if (!whole.error) { done += part.length; continue; }
      if (/fetch|network/i.test(whole.error.message)) { failed.push(...ready.slice(i).map(p => ({ ...p.l, msg: "Not sent: no internet. Press Save again when it is back" }))); break; }
      // one row is wrong, so go one at a time and name it
      for (const p of part) { const { error } = await send([p.row]); if (!error || (error.code === "23505" && /_pkey/.test(error.message))) { done++; continue; } let f: Record<string, string> = {}; try { f = JSON.parse(error.details ?? "{}"); } catch {} failed.push({ ...p.l, msg: plain(error.message), errors: f && typeof f === "object" ? Object.fromEntries(Object.entries(f).map(([k, x]) => [cellOf(form, k), String(x)])) : {} }); } }
    if (stop.current) return; setBusy(""); setRows(failed.length ? failed : start ? [] : Array.from({ length: 5 }, () => line(form)));
    setNote(failed.length ? `${done} saved. ${failed.length} row${failed.length === 1 ? " needs" : "s need"} attention: fix the red cells and press Save again.` : ""); onSaved(done, failed.length); box.current?.scrollIntoView({ block: "nearest" });
  };
  const cell = (r: Line, c: Col, i: number, j: number) => { const off = !shows(form, c, r.v), e = r.errors?.[c.name], cls = `h-9 w-full min-w-32 rounded-lg border px-2 text-sm outline-none focus:ring-2 focus:ring-yellow-400 ${e ? "border-red-600 bg-red-50" : "border-slate-300 bg-white"}`, name = `${c.label}, row ${i + 1}`, v = r.v[c.name] ?? "", own = fixed(form, c, ctx);
    if (off) return <div title="Not needed here" className="h-9 rounded-lg bg-slate-100" />;
    return <>{own.length ? <select aria-label={name} aria-invalid={!!e} className={cls} value={own.find(o => o.toLowerCase() === v.toLowerCase()) ?? (v ? "?" : "")} onPaste={x => paste(x, i, j)} onChange={x => set(r.id, c.name, x.target.value)}><option value="">{""}</option>{v && !own.some(o => o.toLowerCase() === v.toLowerCase()) && <option value="?" disabled>{v}</option>}{own.map(o => <option key={o}>{o}</option>)}</select>
      : <input aria-label={name} aria-invalid={!!e} className={cls} type={c.type === "date" && (!v || /^\d{4}-\d\d-\d\d$/.test(v)) ? "date" : "text"} inputMode={c.type === "number" ? "decimal" : undefined} list={lists[c.name]?.length ? `${form}-${c.name}` : undefined} value={v} onPaste={x => paste(x, i, j)} onChange={x => set(r.id, c.name, x.target.value)} />}{e && <p className="mt-0.5 max-w-48 text-xs font-semibold text-red-700">{e}</p>}</>; };
  return <div ref={box}>{note && <p role="status" className={`mb-3 rounded-xl px-4 py-2.5 text-sm font-semibold ${/attention|Fill/.test(note) ? "bg-red-600 text-white" : "bg-green-100"}`}>{note}</p>}{!note && start && wrong > 0 && <p className="mb-3 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white">{wrong} of {filled.length} rows need attention. They are listed first.</p>}
    {cols.map(c => lists[c.name]?.length && !fixed(form, c, ctx).length ? <datalist key={c.name} id={`${form}-${c.name}`}>{lists[c.name].slice(0, 300).map(o => <option key={o} value={o} />)}</datalist> : null)}
    <div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200"><table className="text-left text-sm"><thead><tr>{["#", ...cols].map((c, j) => <th key={j} className="sticky top-0 z-10 whitespace-nowrap bg-yellow-100 p-2">{typeof c === "string" ? c : <>{c.label}{c.required ? " *" : ""} <button type="button" title="Copy the first value down to empty rows" aria-label={`Copy ${c.label} down`} className="rounded px-1 text-slate-500 hover:bg-yellow-300" onClick={() => down(c.name)}>⤓</button></>}</th>)}<th className="sticky top-0 z-10 bg-yellow-100" /></tr></thead>
      <tbody>{rows.slice(0, SHOW).map((r, i) => <Fragment key={r.id}><tr className={r.msg ? "bg-red-50/60" : ""}><td className="p-1.5 text-slate-500">{i + 1}</td>{cols.map((c, j) => <td key={c.name} className="p-1 align-top">{cell(r, c, i, j)}</td>)}<td className="p-1 align-top"><Act icon="no" label={`Remove row ${i + 1}`} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))} /></td></tr>
        {r.msg && !Object.keys(r.errors ?? {}).some(k => r.errors![k] && cols.some(c => c.name === k && shows(form, c, r.v))) && <tr className="bg-red-50/60"><td /><td colSpan={cols.length + 1} className="px-2 pb-2 font-semibold text-red-700">❗ {r.msg}</td></tr>}</Fragment>)}</tbody></table></div>
    {rows.length > SHOW && <p className="mt-2 text-sm text-slate-600">Showing the first {SHOW} of {rows.length} rows. Save covers all of them.</p>}
    <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" className={btn} disabled={!!busy || !filled.length} onClick={save}>{busy || `Save ${filled.length} row${filled.length === 1 ? "" : "s"}`}</button>{!start && <button type="button" className={ghost} onClick={() => setRows(rs => [...rs, ...Array.from({ length: 5 }, () => line(form))])}>＋ 5 more rows</button>}<span className="text-xs text-slate-500">You can copy cells from Excel and paste them here. {title(form)}.</span></div></div>;
}
export { mini };
