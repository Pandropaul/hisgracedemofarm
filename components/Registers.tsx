"use client";
import { useEffect, useState } from "react";
import { db, must, all } from "@/lib/supabase";
import { assetValue, batches, netPay, of, stock, today, ugx, n, type Rec } from "@/lib/calc";
import { PAGES, lists, type Field as F } from "@/lib/forms";
import { btn, ghost, input, Card, Field, Table, useAction, type Dept, type Me } from "./ui";
const money = /^(Cost|Unit cost|Amount|Basic pay|Allowances|Deductions|Invoiced|Paid|Original amount|Repaid|Budget|Salvage value|Monthly salary)$/;
const staffForms = ["Health record", "Vaccination & deworming", "Stock in", "Stock out"];
export default function Registers({ page, me, depts }: { page: string; me: Me; depts: Dept[] }) {
  const forms = Object.keys(PAGES[page]).filter(f => me.role !== "staff" || staffForms.includes(f));
  const [form, setForm] = useState(forms[0]), [recs, setRecs] = useState<Rec[]>([]), [v, setV] = useState<Record<string, string>>({}), [extra, setExtra] = useState(["", ""]);
  const { busy, run, setMsg, note } = useAction();
  const spec: F[] = PAGES[page][form];
  const load = async () => setRecs(await all<Rec>("records"));
  useEffect(() => { run(load, ""); }, []);
  const value = (f: F) => v[f.name] ?? (f.type === "date" && f.required ? today() : "");
  const options = (key: string) => key === "dept" ? depts.map(d => d.name) : key === "batchcode" ? of(recs, "Broiler batch").map(b => String(b["Batch code"])) : key === "item" ? stock(recs).map(s => s.item) : lists(key);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const data: Record<string, string | number> = {};
    for (const f of spec) { const x = value(f).trim(); if (x) data[f.name] = f.type === "number" ? Number(x) : x; }
    if (extra[0].trim()) data[extra[0].trim()] = extra[1];
    if (form === "Salaries & wages") data["Net pay"] = netPay(data);
    if (form === "Batch activity" && ["Chicks", "Feed", "Medicine", "Other cost", "Sale"].includes(String(data.Activity)) && !(n(data.Amount) > 0)) return setMsg("Enter the amount for this activity.");
    run(async () => { await must(db.from("records").insert({ form, data })); setV({}); setExtra(["", ""]); await load(); });
  };
  const remove = (id: string) => confirm("Delete this record?") && run(async () => { await must(db.from("records").update({ deleted_at: new Date().toISOString() }).eq("id", id)); await load(); }, "Deleted.");
  const show = (r: Rec, name: string) => r.data[name] == null ? "" : money.test(name) ? ugx(n(r.data[name])) : String(r.data[name]);
  const mine = recs.filter(r => r.form === form).sort((a, b) => String((b as Rec & { created_at?: string }).created_at).localeCompare(String((a as Rec & { created_at?: string }).created_at)));
  const extraCols = form === "Salaries & wages" ? ["Net pay"] : form === "Asset register" ? ["Value today"] : form === "Customers & debts" || form === "Liability" ? ["Balance"] : [];
  const computed = (r: Rec) => form === "Salaries & wages" ? ugx(netPay(r.data)) : form === "Asset register" ? ugx(assetValue(r.data)) : form === "Customers & debts" ? ugx(n(r.data.Invoiced) - n(r.data.Paid)) : ugx(n(r.data["Original amount"]) - n(r.data.Repaid));
  return (<>
    <div className="mb-3 flex flex-wrap gap-2">{forms.map(f => <button key={f} onClick={() => { setForm(f); setV({}); setMsg(""); }} className={f === form ? "rounded-full bg-yellow-300 px-4 py-2 font-semibold" : ghost}>{f}</button>)}</div>
    {note}
    {page === "Broiler batches" && me.role !== "staff" && <Card title="Batch results"><Table head={["Batch", "Placed", "Died", "Sold", "Alive", "Mortality", "Cost", "Sales", "Profit", "Cost per bird"]} rows={batches(recs).map(b => [b.code, b.placed, b.died, b.sold, b.alive, b.mortality.toFixed(1) + "%", ugx(b.cost), ugx(b.sales), ugx(b.profit), ugx(b.costPerBird)])} /><p className="mt-2 text-sm text-slate-500">Batch costs and sales are posted to Entries automatically. Do not enter them twice.</p></Card>}
    {page === "Stock & transfers" && me.role !== "staff" && <Card title="Stock on hand"><Table head={["Item", "Quantity", "Unit", "Value at average cost"]} rows={stock(recs).map(s => [s.item, s.qty, s.unit, ugx(s.value)])} /></Card>}
    <Card title={form}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {spec.map(f => { const id = "o-" + f.options, set = (x: string) => setV({ ...v, [f.name]: x });
          return <Field key={form + f.name} label={f.name + (f.required ? " *" : "")}>
            <input className={input} required={f.required} type={f.name === "Month" ? "month" : f.type} min={f.type === "number" ? 0 : undefined} step="any" list={f.options ? id : undefined} placeholder={f.options ? "Choose or type" : ""} value={value(f)} onChange={e => set(e.target.value)} />
            {f.options && <datalist id={id}>{options(f.options).map(o => <option key={o} value={o} />)}</datalist>}
          </Field>; })}
        <Field label="Extra field name"><input className={input} value={extra[0]} onChange={e => setExtra([e.target.value, extra[1]])} /></Field>
        <Field label="Extra value"><input className={input} value={extra[1]} onChange={e => setExtra([extra[0], e.target.value])} /></Field>
        <div className="flex items-end"><button className={btn} disabled={busy}>Save record</button></div>
      </form>
    </Card>
    <Card title="Saved records"><Table head={[...spec.map(f => f.name), ...extraCols, "Other", ""]} rows={mine.map(r => [...spec.map(f => show(r, f.name)), ...extraCols.map(() => computed(r)),
      Object.entries(r.data).filter(([k]) => k !== "Net pay" && !spec.some(f => f.name === k)).map(([k, x]) => `${k}: ${x}`).join(", "),
      me.role === "owner" ? <button key="d" className={ghost} onClick={() => remove(r.id)}>Delete</button> : ""])} /></Card>
  </>);
}
