"use client";
import { useEffect, useRef, useState } from "react";
import { db, must, all } from "@/lib/supabase";
import { today, totals, ugx, type Tx } from "@/lib/calc";
import { CATEGORIES, METHODS } from "@/lib/forms";
import { btn, ghost, input, Card, Field, Table, useAction, type Dept, type Me, type Product } from "./ui";
type Row = Tx & { documents: { storage_path: string }[]; delete_requests: { status: string }[] };
const blank = () => ({ entry_date: today(), kind: "income", product_id: "", department_id: "", quantity: "", amount: "", category: "Sales", payment_method: "Cash", description: "" });
const queue = () => JSON.parse(localStorage.getItem("queue") || "[]") as Record<string, unknown>[];
export default function Entries({ me, depts, products }: { me: Me; depts: Dept[]; products: Product[] }) {
  const [rows, setRows] = useState<Row[]>([]), [f, setF] = useState(blank()), [edit, setEdit] = useState<Row | null>(null), [find, setFind] = useState("");
  const [waiting, setWaiting] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const { busy, run, setMsg, note } = useAction();
  const boss = me.role !== "staff";
  const load = async () => { setRows((await all<Row>("transactions", "*,documents(storage_path),delete_requests(status)")).sort((a, b) => b.entry_date.localeCompare(a.entry_date))); setWaiting(queue().length); };
  const flush = async () => {
    const left = [];
    for (const t of queue()) {
      if (t.created_by !== me.id) { left.push(t); continue; }
      const { error } = await db.from("transactions").insert(t);
      if (error && error.code !== "23505") { left.push(t); setMsg("Not yet sent: " + error.message); }
    }
    localStorage.setItem("queue", JSON.stringify(left));
    await load();
  };
  useEffect(() => { flush().catch(e => setMsg(e.message)); const on = () => flush(); addEventListener("online", on); return () => removeEventListener("online", on); }, []);
  const product = products.find(p => String(p.id) === f.product_id);
  const price = product ? (edit?.product_id === product.id ? Number(edit.unit_price) : Number(product.unit_price)) : 0;
  const amount = product ? Math.round(price * Number(f.quantity || 0)) : Number(f.amount || 0);
  const set = (k: keyof ReturnType<typeof blank>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value, ...(k === "kind" ? { category: e.target.value === "income" ? "Sales" : "Feed", product_id: "" } : {}) });
  const save = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (product ? !(Number(f.quantity) > 0) : !(amount > 0)) return setMsg("Enter a quantity or an amount above zero.");
    if (!product && !f.department_id) return setMsg("Choose a department.");
    const doc = file.current?.files?.[0];
    const t = { entry_date: f.entry_date, kind: f.kind, product_id: product?.id ?? null, department_id: product?.department_id ?? Number(f.department_id), quantity: Number(f.quantity) || null, amount, category: f.category, payment_method: f.payment_method, description: f.description };
    run(async () => {
      let id = edit?.id;
      if (id) await must(db.from("transactions").update(t).eq("id", id));
      else {
        id = crypto.randomUUID();
        const row = { ...t, id, created_by: me.id };
        if (!navigator.onLine) {
          if (doc) throw new Error("Documents need internet. Remove the file or try later.");
          localStorage.setItem("queue", JSON.stringify([...queue(), row])); setWaiting(queue().length); setF(blank());
          return;
        }
        await must(db.from("transactions").insert(row));
      }
      if (doc) {
        const path = `${id}/${Date.now()}-${doc.name.replace(/[^\w.]/g, "_")}`;
        await must(db.storage.from("documents").upload(path, doc));
        await must(db.from("documents").insert({ transaction_id: id, storage_path: path }));
      }
      setF(blank()); setEdit(null); if (file.current) file.current.value = ""; await load();
    }, navigator.onLine ? "Saved." : "Saved on this computer. It will be sent when online.");
  };
  const remove = (x: Row) => {
    const reason = prompt("Why should this be deleted?"); if (!reason) return;
    run(async () => {
      const r = await must(db.from("delete_requests").insert({ transaction_id: x.id, reason }).select().single());
      if (me.role === "owner") await must(db.rpc("decide_delete", { request: (r as { id: number }).id, approve: true }));
      await load();
    }, me.role === "owner" ? "Deleted." : "Sent to the owner for approval.");
  };
  const open = (path: string) => run(async () => { const d = await must(db.storage.from("documents").createSignedUrl(path, 60)); window.open(d!.signedUrl, "_blank"); }, "");
  const month = totals(rows.filter(r => r.entry_date.startsWith(today().slice(0, 7))));
  const shown = rows.filter(r => `${r.entry_date} ${r.description} ${r.category} ${products.find(p => p.id === r.product_id)?.name ?? ""}`.toLowerCase().includes(find.toLowerCase()));
  return (<>
    {note}
    {boss && <Card>This month: income <b>{ugx(month.income)}</b>, expenditure <b>{ugx(month.expense)}</b>, profit <b>{ugx(month.profit)}</b></Card>}
    <Card title={edit ? "Edit entry" : "New entry"}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Date"><input type="date" required className={input} value={f.entry_date} onChange={set("entry_date")} /></Field>
        {boss && <Field label="Type"><select className={input} value={f.kind} onChange={set("kind")}><option value="income">Income</option><option value="expense">Expense</option></select></Field>}
        {f.kind === "income" && <Field label="Product"><select className={input} value={f.product_id} onChange={set("product_id")}><option value="">Other (type the amount)</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} @ {ugx(Number(p.unit_price))}</option>)}</select></Field>}
        {!product && <Field label="Department"><select className={input} value={f.department_id} onChange={set("department_id")}><option value="">Choose…</option>{depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
        <Field label={product ? `Quantity (${product.unit})` : "Quantity (optional)"}><input type="number" min="0" step="any" className={input} value={f.quantity} onChange={set("quantity")} /></Field>
        <Field label="Amount (UGX)"><input type="number" min="0" className={input} readOnly={!!product} value={product ? amount : f.amount} onChange={set("amount")} /></Field>
        <Field label="Category"><input list="cats" className={input} value={f.category} onChange={set("category")} /><datalist id="cats">{CATEGORIES.map(c => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Payment method"><select className={input} value={f.payment_method} onChange={set("payment_method")}>{METHODS.map(m => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Description"><input className={input} value={f.description} onChange={set("description")} /></Field>
        <Field label="Document (optional)"><input ref={file} type="file" className={input} /></Field>
        <div className="flex items-end gap-2"><button className={btn} disabled={busy}>Save</button>{edit && <button type="button" className={ghost} onClick={() => { setEdit(null); setF(blank()); }}>Cancel</button>}</div>
      </form>
    </Card>
    {waiting > 0 && <Card>{waiting} entries waiting for internet.</Card>}
    <Card title="Entries">
      <input placeholder="Search…" className={`${input} mb-3`} value={find} onChange={e => setFind(e.target.value)} />
      <Table head={["Date", "Type", "Item", "Qty", "Amount", "Actions"]} rows={shown.slice(0, 200).map(x => [x.entry_date, x.kind,
        products.find(p => p.id === x.product_id)?.name || x.description || x.category, x.quantity, ugx(Number(x.amount)),
        <div key="a" className="flex flex-wrap gap-1">
          {x.source_record ? <span className="text-xs text-slate-500">from payroll/batch</span> : <>
            {(boss || x.created_by === me.id) && <button className={ghost} onClick={() => { setEdit(x); setF({ entry_date: x.entry_date, kind: x.kind, product_id: String(x.product_id ?? ""), department_id: String(x.department_id ?? ""), quantity: String(x.quantity ?? ""), amount: String(x.amount), category: x.category ?? "", payment_method: x.payment_method ?? "Cash", description: x.description ?? "" }); scrollTo(0, 0); }}>Edit</button>}
            {x.delete_requests.some(d => d.status === "pending") ? <span className="text-xs">Delete pending</span> : <button className={ghost} onClick={() => remove(x)}>Delete</button>}</>}
          {x.documents.map((d, i) => <button key={d.storage_path} className={ghost} onClick={() => open(d.storage_path)}>File {i + 1}</button>)}
        </div>])} />
    </Card>
  </>);
}
