"use client";
import { useEffect, useState } from "react";
import { db, must, all } from "@/lib/supabase";
import { counted, today, totals, ugx, type Tx } from "@/lib/calc";
import { NO_BATCH, EXPENSE_CATS, EXPENSE_ITEMS, INCOME_CATS, METHODS } from "@/lib/forms";
import { loadPicks, type Picks } from "@/lib/picks";
import DocPicker from "./DocPicker";
import ProductForm from "./ProductForm";
import { Badge, Box, btn, Combo, ghost, input, Card, Field, Modal, Table, useAction, type Dept, type Me, type Product } from "./ui";
type Row = Tx & { documents: { storage_path: string }[]; delete_requests: { status: string }[] };
const blank = (kind = "income") => ({ entry_date: today(), kind, item: "", dept: "", quantity: "1", unit_price: "", category: kind === "income" ? "Sales" : "", payment_method: "Cash", notes: "", batch: "", birds: "" });
const queue = () => JSON.parse(localStorage.getItem("queue") || "[]") as Record<string, unknown>[];
export type Sale = { item: string; quantity: number; price: number; date: string };
export default function Entries({ me, depts, products, reload, onReceipt }: { me: Me; depts: Dept[]; products: Product[]; reload: () => Promise<void>; onReceipt: (s: Sale) => void }) {
  const [rows, setRows] = useState<Row[]>([]), [f, setF] = useState(blank()), [edit, setEdit] = useState<Row | null>(null), [picks, setPicks] = useState<Picks>({});
  const [waiting, setWaiting] = useState(0), [doc, setDoc] = useState<File | null>(null), [adding, setAdding] = useState<string | null>(null);
  const { busy, run, setMsg, note } = useAction();
  const boss = me.role !== "staff", owner = me.role === "owner", income = f.kind === "income";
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
  useEffect(() => { flush().catch(e => setMsg(e.message)); loadPicks().then(setPicks); const on = () => flush(); addEventListener("online", on); return () => removeEventListener("online", on); }, []);
  const onSale = products.filter(p => p.active !== false || p.id === edit?.product_id);
  const product = income ? onSale.find(p => p.name.toLowerCase() === f.item.trim().toLowerCase()) : undefined;
  const price = product ? Number(edit?.product_id === product.id ? edit.unit_price : product.unit_price) : Number(f.unit_price || 0);
  const amount = Math.round(price * Number(f.quantity || 0));
  const poultry = (product ? depts.find(d => d.id === product.department_id)?.name : f.dept) === "Poultry", hasBatch = poultry && !!f.batch && f.batch !== NO_BATCH, liveBirds = /^birds?$/i.test(product?.unit ?? "");
  const birds = liveBirds ? f.quantity : f.birds;
  const past = (kind: string) => rows.filter(r => r.kind === kind && !r.product_id && !r.source_record).map(r => (r.description ?? "").split(" — ")[0]).filter(Boolean);
  const items = [...new Set(income ? [...onSale.map(p => p.name), ...past("income")] : [...(picks.item ?? []), ...EXPENSE_ITEMS, ...past("expense")])];
  const cats = [...new Set([...(income ? INCOME_CATS : EXPENSE_CATS), ...rows.filter(r => r.kind === f.kind).map(r => r.category ?? "").filter(Boolean)])];
  const set = (k: keyof ReturnType<typeof blank>) => (v: string) => setF(x => ({ ...x, [k]: v }));
  const save = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (product && !price) return setMsg(owner ? `Set a price for ${product.name} first, under Prices.` : `The owner must set a price for ${product.name} first.`);
    if (!(amount > 0)) return setMsg("Enter a quantity and a unit cost above zero.");
    const dept = product?.department_id ?? depts.find(d => d.name === f.dept)?.id;
    if (!dept) return setMsg("Choose a department.");
    const description = product ? f.notes : f.item.trim() + (f.notes ? " — " + f.notes : "");
    const t = { entry_date: f.entry_date, kind: f.kind, product_id: product?.id ?? null, department_id: dept, quantity: Number(f.quantity), unit_price: price, amount, category: f.category, payment_method: f.payment_method, description, ...(hasBatch ? { batch: f.batch, birds: income ? Number(birds) || 0 : null } : edit?.batch ? { batch: null, birds: null } : {}) };
    const offline = !navigator.onLine;
    run(async () => {
      let id = edit?.id;
      if (id) await must(db.from("transactions").update(t).eq("id", id));
      else {
        id = crypto.randomUUID();
        const row = { ...t, id, created_by: me.id };
        if (offline) {
          if (doc) throw new Error("Documents need internet. Remove the file or try later.");
          localStorage.setItem("queue", JSON.stringify([...queue(), row])); setWaiting(queue().length); setF(blank(f.kind));
          return;
        }
        await must(db.from("transactions").insert(row));
      }
      setF(blank(f.kind)); setEdit(null);
      if (doc) {
        const path = `${id}/${Date.now()}-${doc.name.replace(/[^\w.]/g, "_")}`, up = await db.storage.from("documents").upload(path, doc, { contentType: doc.type });
        if (up.error) { await load(); throw new Error("The entry was saved, but the document was not: " + up.error.message + ". Edit the entry to add it again."); }
        await must(db.from("documents").insert({ transaction_id: id, storage_path: path })); setDoc(null);
      }
      await load();
    }, offline ? "Saved on this computer. It will be sent when online." : !income && !owner ? "Saved. Waiting for the owner to approve." : "Saved.");
  };
  const remove = (x: Row) => {
    const reason = prompt("Why should this be deleted?"); if (!reason) return;
    run(async () => {
      const r = await must(db.from("delete_requests").insert({ transaction_id: x.id, reason }).select().single());
      if (owner) await must(db.rpc("decide_delete", { request: (r as { id: number }).id, approve: true }));
      await load();
    }, owner ? "Deleted." : "Sent to the owner for approval.");
  };
  const open = (path: string) => { const w = window.open("", "_blank"); run(async () => { const d = await must(db.storage.from("documents").createSignedUrl(path, 60)); if (w && d) w.location.href = d.signedUrl; }, ""); };
  const nameOf = (x: Row) => products.find(p => p.id === x.product_id)?.name ?? (x.description?.split(" — ")[0] || x.category || "");
  const startEdit = (x: Row) => { const q = x.quantity ?? 1; setEdit(x); setF({ entry_date: x.entry_date, kind: x.kind, item: nameOf(x), dept: depts.find(d => d.id === x.department_id)?.name ?? "", quantity: String(q), unit_price: String(x.unit_price ?? Number(x.amount) / Number(q)), category: x.category ?? "", payment_method: x.payment_method ?? "Cash", notes: x.product_id ? x.description ?? "" : (x.description ?? "").split(" — ")[1] ?? "", batch: x.batch ?? NO_BATCH, birds: String(x.birds ?? "") }); scrollTo(0, 0); };
  const month = totals(rows.filter(r => r.entry_date.startsWith(today().slice(0, 7)))), pending = rows.filter(r => r.status === "pending").length;
  return (<>
    {note}
    {boss && <Card>This month: income <b>{ugx(month.income)}</b>, expenditure <b>{ugx(month.expense)}</b>, profit <b>{ugx(month.profit)}</b>{pending > 0 && <> · <Badge tone="amber">{pending} waiting for approval, not yet counted</Badge></>}</Card>}
    <Card title={edit ? "Edit entry" : "New entry"} action={<div className="flex gap-1">{(["income", "expense"] as const).map(k => <button key={k} type="button" aria-pressed={f.kind === k} disabled={!!edit} className={f.kind === k ? "rounded-full bg-yellow-300 px-4 py-1.5 font-semibold" : ghost} onClick={() => setF(blank(k))}>{k === "income" ? "Income" : "Expense"}</button>)}</div>}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Date"><input type="date" required className={input} value={f.entry_date} onChange={e => set("entry_date")(e.target.value)} /></Field>
        <Box label={income ? "Product or item *" : "Item paid for *"}><Combo kind={income ? "product" : "expenseitem"} label={income ? "Product or item" : "Item paid for"} required value={f.item} onChange={set("item")} options={items} /></Box>
        <Field label={`Quantity${product ? ` (${product.unit})` : ""} *`}><input type="number" min="0" step="any" required className={input} value={f.quantity} onChange={e => set("quantity")(e.target.value)} /></Field>
        <Field label={`Unit ${income ? "price" : "cost"} (UGX) *`}><input type="number" min="0" step="any" required className={input} readOnly={!!product} value={product ? price : f.unit_price} onChange={e => set("unit_price")(e.target.value)} /></Field>
        <Field label="Total amount (UGX)"><input readOnly tabIndex={-1} className={`${input} font-bold`} value={amount.toLocaleString("en-US")} /></Field>
        {product ? <Field label="Department"><input readOnly className={input} value={depts.find(d => d.id === product.department_id)?.name ?? ""} /></Field> : <Box label="Department *"><Combo kind="dept" label="Department" strict required value={f.dept} onChange={set("dept")} options={depts.map(d => d.name)} /></Box>}
        <Box label="Category *"><Combo kind={income ? "incomecat" : "expensecat"} label="Category" required value={f.category} onChange={set("category")} options={cats} /></Box>
        <Box label="Payment method *"><Combo kind="method" label="Payment method" required value={f.payment_method} onChange={set("payment_method")} options={METHODS} /></Box>
        {poultry && <Box label="Poultry batch *"><Combo label="Poultry batch" strict required kind="batchcode" value={f.batch} onChange={set("batch")} options={[...(picks.batchcode ?? []), NO_BATCH]} /></Box>}
        {hasBatch && income && <Field label="Birds sold from this batch"><input type="number" min="0" step="1" className={input} readOnly={liveBirds} placeholder="0 for eggs or manure" value={birds} onChange={e => set("birds")(e.target.value)} /></Field>}
        <Field label="Notes"><input className={input} value={f.notes} onChange={e => set("notes")(e.target.value)} /></Field>
        <DocPicker file={doc} onFile={setDoc} />
        <div className="flex items-end gap-2"><button className={btn} disabled={busy}>Save</button>{edit && <button type="button" className={ghost} onClick={() => { setEdit(null); setF(blank()); }}>Cancel</button>}</div>
      </form>
      {product && !price && <p className="mt-3 text-sm text-red-700">No price is set for {product.name}. {owner ? <button type="button" className="underline" onClick={() => setAdding(product.name)}>Set it now</button> : "Ask the owner to set it."}</p>}
      {!income && !owner && <p className="mt-3 text-sm text-slate-500">Expenses you enter are sent to the owner for approval before they count.</p>}
    </Card>
    {adding != null && <Modal title={products.some(p => p.name === adding) ? "Set product price" : "Add a product"} onClose={() => setAdding(null)}><ProductForm depts={depts} products={products} start={products.find(p => p.name === adding) ?? { name: adding }} onSaved={async name => { await reload(); setAdding(null); set("item")(name); }} /></Modal>}
    {waiting > 0 && <Card>{waiting} entries waiting for internet.</Card>}
    <Card title="Entries">
      <Table head={["Date", "Type", "Item", "Category", "Department", "Batch", "Qty", "Unit price", "Amount", "Status", "Actions"]} rows={rows.map(x => [x.entry_date, x.kind === "income" ? "Income" : "Expense", nameOf(x), x.category, depts.find(d => d.id === x.department_id)?.name, x.batch, x.quantity, x.unit_price ? ugx(Number(x.unit_price)) : "", ugx(Number(x.amount)),
        <Badge key="s" tone={counted(x) ? "green" : x.status === "pending" ? "amber" : "red"}>{counted(x) ? "Approved" : x.status === "pending" ? "Pending" : "Rejected"}</Badge>,
        <div key="a" className="flex flex-wrap gap-1">
          {x.source_record ? <span className="text-xs text-slate-500">from payroll/batch</span> : <>
            {(boss || x.created_by === me.id) && <button className={ghost} onClick={() => startEdit(x)}>Edit</button>}
            {x.delete_requests.some(d => d.status === "pending") ? <span className="text-xs">Delete pending</span> : <button className={ghost} onClick={() => remove(x)}>Delete</button>}</>}
          {x.kind === "income" && <button className={ghost} onClick={() => onReceipt({ item: nameOf(x), quantity: Number(x.quantity ?? 1), price: Number(x.unit_price ?? x.amount), date: x.entry_date })}>Receipt</button>}
          {x.documents.map((d, i) => <button key={d.storage_path} className={ghost} onClick={() => open(d.storage_path)}>File {i + 1}</button>)}
        </div>])} />
    </Card>
  </>);
}
