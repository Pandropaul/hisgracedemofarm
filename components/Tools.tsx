"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { all, db, must } from "@/lib/supabase";
import { loadPicks, type Picks } from "@/lib/picks";
import { canForm } from "@/lib/access";
import { ENTRIES, fixed, PRODUCTS, suggestions, title, type Col, type Ctx, type Row } from "@/lib/bulk";
import { EXPENSE_ITEMS, lists, NO_BATCH, NO_PLOT } from "@/lib/forms";
import { today, type Rec, type Tx } from "@/lib/calc";
import { AUTO, ID, makeBook, readBook, toRows, type Loaded, type Sheet } from "@/lib/sheets";
import { fieldOptions } from "./RecordFields";
import Bulk, { type Line } from "./Bulk";
import { btn, isBoss, mini, Modal, useAction, type Dept, type Me, type Product } from "./ui";
export function download(b: Blob, name: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
/** what each box offers, in the grid and in the Excel dropdowns */
export function choicesFor(form: string, c: Col, me: Me, ctx: Ctx, picks: Picks, recs: Rec[]): string[] {
  const own = fixed(form, c, ctx); if (own.length || !c.options) return own;
  if (form === ENTRIES) return c.options === "entryitem" ? [...ctx.products.filter(p => p.active !== false).map(p => p.name), ...EXPENSE_ITEMS] : c.options === "batchcode" ? [...(picks.batchcode ?? []), NO_BATCH] : c.options === "block" ? [...(picks.block?.length ? picks.block : lists("block")), NO_PLOT] : suggestions(form, c);
  if (form === PRODUCTS) return lists(c.options);
  return fieldOptions(c, form, ctx.depts as Dept[], picks, recs, isBoss(me), {});
}
/** reads a file, leaves out what the app already has, then shows each form's rows to check and save */
export function ImportRows({ loaded, me, ctx, onDone }: { loaded: { found: Loaded[]; ignored: string[]; skipped: number }; me: Me; ctx: Ctx; onDone: () => void }) {
  const [at, setAt] = useState(0), [saved, setSaved] = useState<string[]>([]), [picks, setPicks] = useState<Picks>({}), [ready, setReady] = useState(false), todo = loaded.found.filter(f => f.rows.length), now = todo[at];
  useEffect(() => { setReady(false); loadPicks().then(p => { setPicks(p); setReady(true); }); }, [at]);
  const start = useMemo((): Line[] => now?.rows.map(r => ({ id: /^[0-9a-f-]{36}$/i.test(r[ID] ?? "") ? r[ID] : crypto.randomUUID(), v: r as Row })) ?? [], [now]), choices = useCallback((c: Col) => now ? choicesFor(now.form, c, me, ctx, picks, []) : [], [now, picks]);
  if (!ready) return <p>Checking the file…</p>;
  return <>{saved.map(s => <p key={s} className="mb-2 rounded-xl bg-green-100 px-4 py-2 text-sm font-medium text-green-900">✓ {s}</p>)}{at === 0 && <>{loaded.skipped > 0 && <p className="mb-2 rounded-xl bg-blue-50 px-4 py-2 text-sm">{loaded.skipped} row{loaded.skipped === 1 ? " was" : "s were"} left out: already in the app, or added by the app itself.</p>}{loaded.ignored.length > 0 && <p className="mb-2 rounded-xl bg-amber-50 px-4 py-2 text-sm">These sheets do not match a form you can use, so they were left out: {loaded.ignored.join(", ")}.</p>}</>}
    {now ? <><h4 className="mb-2 font-semibold text-green-900">{title(now.form)}{todo.length > 1 && <span className="font-normal text-slate-500"> (sheet {at + 1} of {todo.length})</span>}</h4>{now.unknown.length > 0 && <p className="mb-2 rounded-xl bg-amber-50 px-4 py-2 text-sm">These headings are not on this form, so their columns will not be saved: {now.unknown.join(", ")}.</p>}
      <Bulk key={now.form} form={now.form} ctx={ctx} choices={choices} start={start} onSaved={(n, left) => { if (!left) { setSaved(s => [...s, `${title(now.form)}: ${n} saved`]); setAt(at + 1); } }} />{todo.length > at + 1 && <button className={`${mini} mt-3`} onClick={() => setAt(at + 1)}>Skip the rest of this sheet</button>}</>
      : <div><p className="mb-3">{saved.length ? "Import finished." : "There is nothing new to save in this file."}</p><button className={btn} onClick={onDone}>Done</button></div>}</>;
}
export async function openBook(file: File, me: Me, only?: string) {
  const { found, ignored } = await readBook(file, only); let skipped = 0; const keep: Loaded[] = [];
  for (const f of found) { if (!canForm(me, f.form)) { ignored.push(title(f.form)); continue; } const ids = f.rows.map(r => r[ID]).filter(x => /^[0-9a-f-]{36}$/i.test(x ?? "")), have = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) for (const r of (await must(db.from(f.form === ENTRIES ? "transactions" : "records").select("id").in("id", ids.slice(i, i + 100)))) as { id: string }[]) have.add(r.id);
    const goods = f.form === PRODUCTS ? new Set(((await must(db.from("products").select("name"))) as { name: string }[]).map(p => p.name.trim().toLowerCase())) : null;
    const rows = f.rows.filter(r => !have.has(r[ID]) && !r[AUTO] && !goods?.has((r.name ?? "").trim().toLowerCase())); skipped += f.rows.length - rows.length; keep.push({ ...f, rows }); }
  if (!keep.length && !skipped) throw new Error(ignored.length ? `No sheet matches a form you can use: ${ignored.join(", ")}. Start from the Template.` : "This file is empty."); return { found: keep, ignored, skipped };
}
/** Add many, Template, Import and Export, for one form */
export default function Tools({ form, me, depts, products, recs, tx, picks, onDone }: { form: string; me: Me; depts: Dept[]; products: Product[]; recs: Rec[]; tx?: Tx[]; picks: Picks; onDone: () => Promise<void> | void }) {
  const [many, setMany] = useState(false), [loaded, setLoaded] = useState<Awaited<ReturnType<typeof openBook>> | null>(null), [ok, setOk] = useState(""), file = useRef<HTMLInputElement>(null), { busy, run, note } = useAction(), ctx: Ctx = { depts, products };
  const choices = useCallback((c: Col) => choicesFor(form, c, me, ctx, picks, recs), [form, picks, recs, depts, products]), name = title(form);
  const book = (rows: Row[], what: string) => run(async () => { const s: Sheet = { form, rows, lists: choices }; download(await makeBook([s]), `${name} ${what}.xlsx`.replace(/&/g, "and")); }, "");
  const close = () => { setMany(false); setLoaded(null); setOk(""); onDone(); };
  return <div className="flex flex-wrap items-center gap-1"><button type="button" className={mini} onClick={() => setMany(true)}>＋ Add many</button><button type="button" className={mini} disabled={busy} title="An empty Excel file for this form" onClick={() => book([], "template")}>Template</button><button type="button" className={mini} disabled={busy} onClick={() => file.current?.click()}>Import</button>
    <button type="button" className={mini} disabled={busy} title="Save these records as an Excel file" onClick={() => run(async () => { const list = form === ENTRIES ? await all<Tx>("transactions") : []; await book(toRows(form, recs, list, ctx), today()); }, "")}>Export</button>
    <input ref={file} hidden type="file" aria-label={`Import ${name}`} accept=".xlsx,.csv" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run(async () => setLoaded(await openBook(f, me, form)), ""); }} />{note && <div className="w-full">{note}</div>}{tx && null}
    {many && <Modal wide title={`Add many: ${name}`} onClose={close}>{ok && <p role="status" className="mb-3 rounded-xl bg-green-100 px-4 py-2.5 text-sm font-medium text-green-900">✓ {ok}</p>}<Bulk form={form} ctx={ctx} choices={choices} onSaved={(n, left) => { setOk(left ? "" : `${n} saved.`); if (n) onDone(); }} /></Modal>}
    {loaded && <Modal wide title={`Import: ${name}`} onClose={close}><ImportRows loaded={loaded} me={me} ctx={ctx} onDone={close} /></Modal>}</div>;
}
