"use client";
import { useRef, useState } from "react";
import { all } from "@/lib/supabase";
import { canForm } from "@/lib/access";
import { ENTRIES, ORDER, PRODUCTS, title, type Ctx } from "@/lib/bulk";
import { today, type Rec, type Tx } from "@/lib/calc";
import { loadPicks } from "@/lib/picks";
import { makeBook, toRows } from "@/lib/sheets";
import { choicesFor, download, ImportRows, openBook } from "./Tools";
import { btn, Card, ghost, mini, useAction, type Dept, type Me, type Product } from "./ui";
/** the whole farm at once: templates, export and import */
export default function Transfer({ me, depts, products, reload }: { me: Me; depts: Dept[]; products: Product[]; reload: () => Promise<void> }) {
  const forms = ORDER.filter(f => canForm(me, f)), [on, setOn] = useState<string[]>(forms), [loaded, setLoaded] = useState<Awaited<ReturnType<typeof openBook>> | null>(null), file = useRef<HTMLInputElement>(null), { busy, run, note } = useAction(), ctx: Ctx = { depts, products }, chosen = forms.filter(f => on.includes(f));
  const make = (full: boolean) => run(async () => {
    if (!chosen.length) throw new Error("Tick at least one form."); const picks = await loadPicks(), recs = full ? await all<Rec>("records") : [], tx = full && chosen.includes(ENTRIES) ? await all<Tx>("transactions") : [];
    const papers = recs.filter(r => r.form === "Document"), extra = full && on.length === forms.length && papers.length ? [{ sheet: "Papers made", data: [["Number", "Type", "Date", "Customer", "Total"], ...papers.map(p => ["Number", "Type", "Date", "Customer", "Total"].map(k => String(p.data[k] ?? "")))] }] : [];
    download(await makeBook(chosen.map(form => ({ form, rows: full ? toRows(form, recs, tx, ctx) : [], lists: c => choicesFor(form, c, me, ctx, picks, recs) })), extra), full ? `His Grace farm data ${today()}.xlsx` : "His Grace template.xlsx"); }, full ? "Exported. Look in your downloads." : "Template downloaded. Fill it in Excel, then import it here.");
  if (loaded) return <Card title="Check, then save"><ImportRows loaded={loaded} me={me} ctx={ctx} onDone={() => { setLoaded(null); reload(); }} /><button className={`${ghost} mt-4`} onClick={() => { setLoaded(null); reload(); }}>Close without saving the rest</button></Card>;
  return <>{note}<Card title="Import a file"><p className="mb-3 text-sm text-slate-600">Use a file made from the template, or one exported from here. You see every row and can fix it before anything is saved. Rows already in the app are left out.</p><button className={btn} disabled={busy} onClick={() => file.current?.click()}>⬆ Import a file</button><input ref={file} hidden type="file" aria-label="Import a file" accept=".xlsx,.csv" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run(async () => setLoaded(await openBook(f, me)), ""); }} /></Card>
    <Card title="Template and export" action={<div className="flex gap-1"><button className={mini} onClick={() => setOn(forms)}>Tick all</button><button className={mini} onClick={() => setOn([])}>Clear</button></div>}>
      <div className="mb-4 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">{forms.map(f => <label key={f} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-green-900" checked={on.includes(f)} onChange={e => setOn(e.target.checked ? [...on, f] : on.filter(x => x !== f))} />{title(f)}</label>)}</div>
      <div className="flex flex-wrap gap-2"><button className={btn} disabled={busy} onClick={() => make(false)}>⬇ Download template</button><button className={btn} disabled={busy} onClick={() => make(true)}>⬇ Export data</button></div>
      <p className="mt-3 text-sm text-slate-500">Each form becomes one sheet in the Excel file. {forms.includes(PRODUCTS) ? "An export is a copy of the records, not of photos and PDFs, so it does not replace a full backup." : ""}</p></Card></>;
}
