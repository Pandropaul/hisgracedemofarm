"use client";
import { useEffect, useState } from "react";
import { db, must, all } from "@/lib/supabase";
import { age, assetValue, batches, breeding, netPay, stock, today, ugx, n, type Rec, type Tx } from "@/lib/calc";
import { EDITABLE, named, nextBatch, NO_BATCH, PAGES, sexOf, visible, youngOf, lists, type Field as F } from "@/lib/forms";
import { loadPicks, type Picks } from "@/lib/picks";
import AnimalCard from "./AnimalCard";
import { useAdder } from "./Adder";
import RecordFields, { fieldOptions, money } from "./RecordFields";
import { Badge, btn, ghost, input, Card, Field, Table, useAction, type Dept, type Me } from "./ui";
const staffForms = ["Task", "Health record", "Vaccination & deworming", "Stock in", "Stock out"];
export default function Registers({ page, me, depts }: { page: string; me: Me; depts: Dept[] }) {
  const forms = Object.keys(PAGES[page]).filter(f => me.role !== "staff" || staffForms.includes(f));
  const [form, setForm] = useState(forms[0]), [recs, setRecs] = useState<Rec[]>([]), [tx, setTx] = useState<Tx[]>([]), [v, setV] = useState<Record<string, string>>({}), [extra, setExtra] = useState(["", ""]), [picks, setPicks] = useState<Picks>({}), [edit, setEdit] = useState<Rec | null>(null), [look, setLook] = useState<Rec | null>(null);
  const { busy, run, setMsg, note } = useAction();
  const spec: F[] = PAGES[page][form].filter(f => visible(form, f, v)).map(f => f.name === "Batch" && v.Department === "Poultry" ? { ...f, required: true } : f), head: F[] = PAGES[page][form], cols = head.filter(f => form !== "Animal register" || !/^(Earlier|Castrated)/.test(f.name)), boss = me.role !== "staff";
  const load = async () => { setRecs(await all<Rec>("records")); setPicks(await loadPicks()); if (page === "Poultry") setTx(await all<Tx>("transactions")); };
  const version = useAdder()?.version;
  useEffect(() => { run(load, ""); }, [version]);
  const reset = () => { setV({}); setExtra(["", ""]); setEdit(null); };
  const value = (f: F) => v[f.name] ?? (edit ? "" : f.type === "date" && f.required && !/Due|Expected/i.test(f.name) ? today() : f.name === "Status" ? (form === "Task" ? "To do" : "Active") : "");
  const change = (name: string, x: string) => {
    const next = { ...v, [name]: x };
    if (form === "Salaries & wages" && name === "Employee name") { const e = recs.find(r => r.form === "Staff register" && r.data["Full name"] === x)?.data; if (e) { if (e["Monthly salary"]) next["Basic pay"] = String(e["Monthly salary"]); if (e.Department) next.Department = String(e.Department); } }
    if (form === "Broiler batch" && name === "Bird type") next["Batch code"] = nextBatch(x, [...(picks.batchcode ?? []), ...recs.filter(r => r.form === form).map(r => String(r.data["Batch code"]))]);
    if (form === "Animal register" && name === "Animal type" && sexOf(x)) next.Sex = sexOf(x);
    if (form === "Birth record") { if (name === "Mother tag") { const m = recs.find(r => r.form === "Animal register" && r.data["Tag number"] === x)?.data; if (m) next["Count young as"] = youngOf(String(m["Animal type"])); } if (/^(Males|Females)$/.test(name) && n(next.Males) + n(next.Females) > n(next["Born alive"])) next["Born alive"] = String(n(next.Males) + n(next.Females)); }
    if (name === "Department" && x !== "Poultry") delete next.Batch;
    if (form === "Stock in" && name === "Item") { const e = recs.filter(r => r.form === "Stock in" && r.data.Item === x).pop()?.data; if (e) { next.Unit ||= String(e.Unit ?? ""); next.Category ||= String(e.Category ?? ""); } }
    if (form === "Customers & debts" && name === "Buyer name") { const e = recs.find(r => r.form === form && r.data["Buyer name"] === x)?.data; if (e) for (const k of ["Phone", "Email", "Location"]) next[k] ||= String(e[k] ?? ""); }
    setV(next);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const data: Record<string, string | number> = {};
    if (edit) for (const [k, x] of Object.entries(edit.data)) if (!head.some(f => f.name === k)) data[k] = x;
    for (const f of spec) { const x = value(f).trim(); if (x) data[f.name] = f.type === "number" ? Number(x) : x; }
    if (data.Batch === NO_BATCH) delete data.Batch;
    if (extra[0].trim()) data[extra[0].trim()] = extra[1];
    if (form === "Salaries & wages") data["Net pay"] = netPay(data);
    if (form === "Batch activity" && data.Activity !== "Death" && !(n(data.Amount) > 0)) return setMsg("Enter the amount for this activity.");
    if (form === "Birth record" && !(n(data["Born alive"]) + n(data["Born dead"]) > 0)) return setMsg("Enter how many young were born.");
    if (form === "Birth record" && n(data.Males) + n(data.Females) > n(data["Born alive"])) return setMsg("Males and females are more than the number born alive.");
    run(async () => { await must(edit ? db.from("records").update({ data }).eq("id", edit.id) : db.from("records").insert({ form, data })); reset(); await load(); },
      !edit && me.role === "manager" && (form === "Salaries & wages" || (form === "Broiler batch" && n(data["Cost per bird"]) > 0) || (form === "Batch activity" && !["Sale", "Death"].includes(String(data.Activity)))) ? "Saved. The expense is waiting for the owner to approve." : "Saved.");
  };
  const remove = (id: string) => confirm("Delete this record?") && run(async () => { await must(db.from("records").update({ deleted_at: new Date().toISOString() }).eq("id", id)); await load(); }, "Deleted.");
  const status = (id: string, s: string) => run(async () => { await must(db.rpc("set_task_status", { task: id, new_status: s })); await load(); }, "Task updated.");
  const show = (r: Rec, name: string) => r.data[name] == null ? "" : money.test(name) ? ugx(n(r.data[name])) : form === "Task" && name === "Status" ? <select aria-label="Task status" className={`${input} !w-36`} value={String(r.data.Status)} onChange={e => status(r.id, e.target.value)}>{lists("taskstatus").map(o => <option key={o}>{o}</option>)}</select>
    : name === "Priority" ? <Badge tone={r.data[name] === "High" ? "red" : r.data[name] === "Medium" ? "amber" : "blue"}>{r.data[name]}</Badge> : String(r.data[name]);
  const mine = recs.filter(r => r.form === form).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const calc: Record<string, [string, (r: Rec) => string | number][]> = { "Salaries & wages": [["Net pay", r => ugx(netPay(r.data))]], "Asset register": [["Value today", r => ugx(assetValue(r.data))]], "Customers & debts": [["Balance", r => ugx(n(r.data.Invoiced) - n(r.data.Paid))]], "Liability": [["Balance", r => ugx(n(r.data["Original amount"]) - n(r.data.Repaid))]], "Staff register": [["Age", r => age(r.data["Date of birth"])]], "Animal register": [["Age (years)", r => age(r.data["Date of birth"])], ...([["Times given birth", "births"], ["Young produced", "young"], ["Male young", "male"], ["Female young", "female"]] as const).map(([h, k]): [string, (r: Rec) => string | number] => [h, r => r.data.Sex === "Female" ? breeding(recs, r.data)[k] : ""])] };
  const c = calc[form] ?? [], canEdit = boss && EDITABLE.includes(form), canAdd = boss || form !== "Task";
  return (<>
    <div className="mb-3 flex flex-wrap gap-2">{forms.map(f => <button key={f} onClick={() => { setForm(f); reset(); setMsg(""); }} className={f === form ? "rounded-full bg-yellow-300 px-4 py-2 font-semibold" : ghost}>{named(f)}</button>)}</div>
    {note}
    {page === "Poultry" && boss && <Card title="Batches: cost and results"><Table head={["Batch number", "Birds", "Age (days)", "Alive", "Total cost", "Cost per bird", "Sales", "Profit", "Placed", "Died", "Sold", "Mortality", "Bird cost", "Feed and stock used", "Other costs"]} empty="Open a poultry batch below." rows={batches(recs, tx).map(b => [<b key="c">{b.code}</b>, b.bird, b.age, b.alive, <b key="t">{ugx(b.cost)}</b>, ugx(b.costPerBird), ugx(b.sales), <b key="p" className={b.profit < 0 ? "text-red-700" : "text-green-800"}>{ugx(b.profit)}</b>, b.placed, b.died, b.sold, b.mortality.toFixed(1) + "%", ugx(b.purchase), ugx(b.issued), ugx(b.other)])} /><p className="mt-2 text-sm text-slate-500">The cost of the birds and the batch activities below are posted to Entries for you, so do not enter them twice. Feed taken from the store is charged to the batch when you record Stock out, so do not also mark the feed purchase with a batch.</p></Card>}
    {page === "Stock & transfers" && boss && <Card title="Stock on hand"><Table head={["Item", "Quantity", "Unit", "Value at average cost"]} rows={stock(recs).map(s => [s.item, s.qty, s.unit, ugx(s.value)])} /></Card>}
    {canAdd && <Card title={edit ? `Edit: ${named(form)}` : named(form)}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <RecordFields form={form} spec={spec} value={value} change={change} options={f => fieldOptions(f, form, depts, picks, recs, boss, v)} />
        <Field label="Extra field name (optional)"><input className={input} value={extra[0]} onChange={e => setExtra([e.target.value, extra[1]])} /></Field>
        <Field label="Extra value"><input className={input} value={extra[1]} onChange={e => setExtra([extra[0], e.target.value])} /></Field>
        <div className="flex items-end gap-2"><button className={btn} disabled={busy}>{edit ? "Save changes" : "Save record"}</button>{edit && <button type="button" className={ghost} onClick={reset}>Cancel</button>}</div>
      </form>
      {form === "Broiler batch" && n(v["Chicks placed"]) * n(v["Cost per bird"]) > 0 && <p className="mt-3 rounded-xl bg-green-50 px-3 py-2">Cost of the birds for this batch: <b>{ugx(n(v["Chicks placed"]) * n(v["Cost per bird"]))}</b>. It will be recorded as a Poultry expense.</p>}
      {form === "Birth record" && <p className="mt-3 text-sm text-slate-500">The young born alive are added to your animal numbers for you, so do not also enter them under Livestock movement.</p>}
    </Card>}
    <Card title={form === "Task" ? "Tasks" : "Saved records"}><Table head={[...cols.map(f => named(f.name)), ...c.map(x => x[0]), "Other", "Actions"]} rows={mine.map(r => [...cols.map(f => show(r, f.name)), ...c.map(x => x[1](r)),
      Object.entries(r.data).filter(([k]) => !["Net pay", "Updated", "Birth record"].includes(k) && !head.some(f => f.name === k)).map(([k, x]) => `${k}: ${x}`).join(", "),
      <div key="x" className="flex gap-1">{form === "Animal register" && <button className={ghost} onClick={() => setLook(r)}>View</button>}{canEdit && <button className={ghost} onClick={() => { setEdit(r); setV(Object.fromEntries(Object.entries(r.data).map(([k, x]) => [k, String(x)]))); scrollTo(0, 0); }}>Edit</button>}{me.role === "owner" && <button className={ghost} onClick={() => remove(r.id)}>Delete</button>}</div>])} /></Card>
    {look && <AnimalCard animal={look} recs={recs} onClose={() => setLook(null)} onBirth={() => { setLook(null); setForm("Birth record"); setEdit(null); setV({ "Mother tag": String(look.data["Tag number"]), "Count young as": youngOf(String(look.data["Animal type"])) }); scrollTo(0, 0); }} />}
  </>);
}
