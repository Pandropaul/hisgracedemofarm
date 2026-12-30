"use client";
import { useEffect, useState } from "react";
import { db, must, all } from "@/lib/supabase";
import { age, assetValue, batches, netPay, stock, today, ugx, n, type Rec } from "@/lib/calc";
import { EDITABLE, PAGES, lists, type Field as F } from "@/lib/forms";
import { loadPicks, type Picks } from "@/lib/picks";
import { Badge, Box, btn, Combo, ghost, input, Card, Field, Table, useAction, type Dept, type Me } from "./ui";
const money = /^(Cost|Unit cost|Amount|Basic pay|Allowances|Deductions|Invoiced|Paid|Original amount|Repaid|Budget|Salvage value|Monthly salary)$/;
const staffForms = ["Task", "Health record", "Vaccination & deworming", "Stock in", "Stock out"];
export default function Registers({ page, me, depts }: { page: string; me: Me; depts: Dept[] }) {
  const forms = Object.keys(PAGES[page]).filter(f => me.role !== "staff" || staffForms.includes(f));
  const [form, setForm] = useState(forms[0]), [recs, setRecs] = useState<Rec[]>([]), [v, setV] = useState<Record<string, string>>({}), [extra, setExtra] = useState(["", ""]), [picks, setPicks] = useState<Picks>({}), [edit, setEdit] = useState<Rec | null>(null);
  const { busy, run, setMsg, note } = useAction();
  const spec: F[] = PAGES[page][form], boss = me.role !== "staff";
  const load = async () => { setRecs(await all<Rec>("records")); setPicks(await loadPicks()); };
  useEffect(() => { run(load, ""); }, []);
  const reset = () => { setV({}); setExtra(["", ""]); setEdit(null); };
  const value = (f: F) => v[f.name] ?? (edit ? "" : f.type === "date" && f.required && !/Due|Expected/.test(f.name) ? today() : f.name === "Status" ? (form === "Task" ? "To do" : "Active") : "");
  const own: Record<string, string[]> = { dept: depts.map(d => d.name), item: [...(picks.item ?? []), ...lists("items")], instock: boss ? stock(recs).filter(s => s.qty > 0).map(s => s.item) : picks.item ?? [], asset: [...(picks.asset ?? []), ...lists("assets")], ownasset: picks.asset ?? [], tagbatch: [...(picks.tag ?? []), ...(picks.batchcode ?? [])] };
  const options = (f: F) => {
    const key = f.options!, used = f.strict ? [] : recs.filter(r => r.form === form).map(r => String(r.data[f.name] ?? "").trim());
    return [...new Set([...(own[key] ?? picks[key] ?? []), ...(own[key] ? [] : lists(key)), ...used])].filter(Boolean);
  };
  const change = (name: string, x: string) => {
    const next = { ...v, [name]: x };
    if (form === "Salaries & wages" && name === "Employee name") { const e = recs.find(r => r.form === "Staff register" && r.data["Full name"] === x)?.data; if (e) { if (e["Monthly salary"]) next["Basic pay"] = String(e["Monthly salary"]); if (e.Department) next.Department = String(e.Department); } }
    if (form === "Stock in" && name === "Item") { const e = recs.filter(r => r.form === "Stock in" && r.data.Item === x).pop()?.data; if (e) { next.Unit ||= String(e.Unit ?? ""); next.Category ||= String(e.Category ?? ""); } }
    if (form === "Customers & debts" && name === "Buyer name") { const e = recs.find(r => r.form === form && r.data["Buyer name"] === x)?.data; if (e) for (const k of ["Phone", "Email", "Location"]) next[k] ||= String(e[k] ?? ""); }
    setV(next);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const data: Record<string, string | number> = {};
    if (edit) for (const [k, x] of Object.entries(edit.data)) if (!spec.some(f => f.name === k)) data[k] = x;
    for (const f of spec) { const x = value(f).trim(); if (x) data[f.name] = f.type === "number" ? Number(x) : x; }
    if (extra[0].trim()) data[extra[0].trim()] = extra[1];
    if (form === "Salaries & wages") data["Net pay"] = netPay(data);
    if (form === "Batch activity" && data.Activity !== "Death" && !(n(data.Amount) > 0)) return setMsg("Enter the amount for this activity.");
    run(async () => { await must(edit ? db.from("records").update({ data }).eq("id", edit.id) : db.from("records").insert({ form, data })); reset(); await load(); },
      !edit && me.role === "manager" && (form === "Salaries & wages" || (form === "Batch activity" && !["Sale", "Death"].includes(String(data.Activity)))) ? "Saved. The expense is waiting for the owner to approve." : "Saved.");
  };
  const remove = (id: string) => confirm("Delete this record?") && run(async () => { await must(db.from("records").update({ deleted_at: new Date().toISOString() }).eq("id", id)); await load(); }, "Deleted.");
  const status = (id: string, s: string) => run(async () => { await must(db.rpc("set_task_status", { task: id, new_status: s })); await load(); }, "Task updated.");
  const show = (r: Rec, name: string) => r.data[name] == null ? "" : money.test(name) ? ugx(n(r.data[name])) : form === "Task" && name === "Status" ? <select aria-label="Task status" className={`${input} !w-36`} value={String(r.data.Status)} onChange={e => status(r.id, e.target.value)}>{lists("taskstatus").map(o => <option key={o}>{o}</option>)}</select>
    : name === "Priority" ? <Badge tone={r.data[name] === "High" ? "red" : r.data[name] === "Medium" ? "amber" : "blue"}>{r.data[name]}</Badge> : String(r.data[name]);
  const mine = recs.filter(r => r.form === form).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const calc: Record<string, [string, (r: Rec) => string | number]> = { "Salaries & wages": ["Net pay", r => ugx(netPay(r.data))], "Asset register": ["Value today", r => ugx(assetValue(r.data))], "Customers & debts": ["Balance", r => ugx(n(r.data.Invoiced) - n(r.data.Paid))], "Liability": ["Balance", r => ugx(n(r.data["Original amount"]) - n(r.data.Repaid))], "Staff register": ["Age", r => age(r.data["Date of birth"])], "Animal register": ["Age (years)", r => age(r.data["Date of birth"])] };
  const c = calc[form], canEdit = boss && EDITABLE.includes(form), canAdd = boss || form !== "Task";
  return (<>
    <div className="mb-3 flex flex-wrap gap-2">{forms.map(f => <button key={f} onClick={() => { setForm(f); reset(); setMsg(""); }} className={f === form ? "rounded-full bg-yellow-300 px-4 py-2 font-semibold" : ghost}>{f}</button>)}</div>
    {note}
    {page === "Broiler batches" && boss && <Card title="Batch results"><Table head={["Batch", "Placed", "Died", "Sold", "Alive", "Mortality", "Cost", "Sales", "Profit", "Cost per bird"]} rows={batches(recs).map(b => [b.code, b.placed, b.died, b.sold, b.alive, b.mortality.toFixed(1) + "%", ugx(b.cost), ugx(b.sales), ugx(b.profit), ugx(b.costPerBird)])} /><p className="mt-2 text-sm text-slate-500">Batch costs and sales are posted to Entries automatically. Do not enter them twice.</p></Card>}
    {page === "Stock & transfers" && boss && <Card title="Stock on hand"><Table head={["Item", "Quantity", "Unit", "Value at average cost"]} rows={stock(recs).map(s => [s.item, s.qty, s.unit, ugx(s.value)])} /></Card>}
    {canAdd && <Card title={edit ? `Edit: ${form}` : form}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {spec.map(f => { const label = f.name + (money.test(f.name) ? " (UGX)" : "") + (f.required ? " *" : ""), key = form + f.name;
          return f.options ? <Box key={key} label={label}><Combo label={f.name} strict={f.strict} required={f.required} value={value(f)} onChange={x => change(f.name, x)} options={options(f)} /></Box>
            : <Field key={key} label={label}><input className={input} required={f.required} type={f.name === "Month" ? "month" : f.type} min={f.type === "number" ? 0 : undefined} step={f.type === "number" ? "any" : undefined} value={value(f)} onChange={e => change(f.name, e.target.value)} /></Field>; })}
        <Field label="Extra field name (optional)"><input className={input} value={extra[0]} onChange={e => setExtra([e.target.value, extra[1]])} /></Field>
        <Field label="Extra value"><input className={input} value={extra[1]} onChange={e => setExtra([extra[0], e.target.value])} /></Field>
        <div className="flex items-end gap-2"><button className={btn} disabled={busy}>{edit ? "Save changes" : "Save record"}</button>{edit && <button type="button" className={ghost} onClick={reset}>Cancel</button>}</div>
      </form>
    </Card>}
    <Card title={form === "Task" ? "Tasks" : "Saved records"}><Table head={[...spec.map(f => f.name), ...(c ? [c[0]] : []), "Other", "Actions"]} rows={mine.map(r => [...spec.map(f => show(r, f.name)), ...(c ? [c[1](r)] : []),
      Object.entries(r.data).filter(([k]) => !["Net pay", "Updated"].includes(k) && !spec.some(f => f.name === k)).map(([k, x]) => `${k}: ${x}`).join(", "),
      <div key="x" className="flex gap-1">{canEdit && <button className={ghost} onClick={() => { setEdit(r); setV(Object.fromEntries(Object.entries(r.data).map(([k, x]) => [k, String(x)]))); scrollTo(0, 0); }}>Edit</button>}{me.role === "owner" && <button className={ghost} onClick={() => remove(r.id)}>Delete</button>}</div>])} /></Card>
  </>);
}
