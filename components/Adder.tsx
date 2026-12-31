"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { db, insertOnce, must } from "@/lib/supabase";
import { n, today, type Rec } from "@/lib/calc";
import { named, nextBatch, PAGES, sexOf, visible } from "@/lib/forms";
import { loadPicks, type Picks } from "@/lib/picks";
import { canForm } from "@/lib/access";
import ProductForm from "./ProductForm";
import RecordFields, { fieldOptions } from "./RecordFields";
import { btn, isBoss, Field, input, Modal, useAction, type Dept, type Me, type Product } from "./ui";
/** which menu item each dropdown's new choices belong to */
export const TARGETS: Record<string, { page: string; form: string; name: string; what: string }> = {
  employee: { page: "Payroll", form: "Staff register", name: "Full name", what: "employee" }, customer: { page: "Customers & registers", form: "Customers & debts", name: "Buyer name", what: "customer" },
  supplier: { page: "Customers & registers", form: "Supplier", name: "Supplier name", what: "supplier" }, asset: { page: "Assets", form: "Asset register", name: "Description", what: "asset" }, ownasset: { page: "Assets", form: "Asset register", name: "Description", what: "asset" },
  item: { page: "Stock & transfers", form: "Stock in", name: "Item", what: "stock item" }, instock: { page: "Stock & transfers", form: "Stock in", name: "Item", what: "stock item" }, batchcode: { page: "Poultry", form: "Broiler batch", name: "Batch code", what: "poultry batch" },
  mother: { page: "Livestock & plants", form: "Animal register", name: "Tag number", what: "female animal" }, house: { page: "Poultry", form: "Poultry house", name: "House name", what: "poultry house" }, block: { page: "Tasks & harvest", form: "Plot", name: "Plot name", what: "plot" }, tag: { page: "Livestock & plants", form: "Animal register", name: "Tag number", what: "animal" }, tagbatch: { page: "Livestock & plants", form: "Animal register", name: "Tag number", what: "animal" }
};
type Ask = { kind: string; label: string; typed: string; done: (v: string) => void };
type Ctx = { can: (kind: string | undefined, strict?: boolean) => boolean; text: (kind: string | undefined, label: string) => string; open: (a: Ask) => void; more: (kind?: string) => string[]; version: number };
const Context = createContext<Ctx | null>(null);
export const useAdder = () => useContext(Context);
function RecordAdd({ ask, depts, onSaved }: { ask: Ask; depts: Dept[]; onSaved: (v: string) => void }) {
  const t = TARGETS[ask.kind], [v, setV] = useState<Record<string, string>>({ [t.name]: ask.typed, ...(ask.kind === "mother" ? { Sex: "Female" } : {}) }), spec = PAGES[t.page][t.form].filter(f => visible(t.form, f, v)), [picks, setPicks] = useState<Picks>({}), { busy, run, note, errors } = useAction(), [id] = useState(() => crypto.randomUUID());
  useEffect(() => { loadPicks().then(setPicks); }, []);
  const value = (f: { name: string; type: string; required?: boolean }) => v[f.name] ?? (f.type === "date" && f.required && !/Expected/.test(f.name) ? today() : f.name === "Status" || f.name === "Stage" ? "Active" : "");
  const save = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const data: Record<string, string | number> = {}; for (const f of spec) { const x = value(f).trim(); if (x) data[f.name] = f.type === "number" ? n(x) : x; }
    await insertOnce("records", { id, form: t.form, data }); onSaved(String(data[t.name])); }); };
  return <>{note}<p className="mb-3 text-sm text-slate-600">This is saved under <b>{t.page}, {named(t.form)}</b>, then chosen for you.</p><form onSubmit={save} className="grid gap-3 sm:grid-cols-2"><RecordFields errors={errors} form={t.form} spec={spec} value={value} change={(k, x) => setV(o => ({ ...o, [k]: x, ...(k === "Bird type" ? { "Batch code": nextBatch(x, [...(picks.batchall ?? []), ...(picks.batchused ?? [])]) } : k === "Animal type" && sexOf(x) ? { Sex: sexOf(x) } : {}) }))} options={f => fieldOptions(f, t.form, depts, picks, [] as Rec[], false, v)} /><div className="flex items-end"><button className={btn} disabled={busy}>Save {t.what}</button></div></form></>;
}
function NameAdd({ ask, save }: { ask: Ask; save: (v: string) => Promise<void> }) {
  const [v, setV] = useState(ask.typed), { busy, run, note } = useAction();
  return <form onSubmit={e => { e.preventDefault(); if (v.trim()) run(() => save(v.trim())); }}>{note}<Field label={`New ${ask.label.toLowerCase()}`}><input autoFocus required className={input} value={v} onChange={e => setV(e.target.value)} /></Field><button className={`${btn} mt-3`} disabled={busy}>Add</button></form>;
}
export default function Adder({ me, depts, products, reload, children }: { me: Me; depts: Dept[]; products: Product[]; reload: () => Promise<void>; children: ReactNode }) {
  const [stack, setStack] = useState<Ask[]>([]), [extra, setExtra] = useState<Record<string, string[]>>({}), [version, setVersion] = useState(0);
  useEffect(() => { db.from("records").select("data").eq("form", "List option").is("deleted_at", null).limit(1000).then(({ data }) => { const m: Record<string, string[]> = {}; for (const r of data ?? []) (m[r.data.List] ??= []).push(r.data.Value); setExtra(m); }); }, []);
  const boss = isBoss(me), owner = me.role === "owner";
  const allowed = (k: string) => k === "dept" || k === "product" ? owner : !!TARGETS[k] && canForm(me, TARGETS[k].form) && (me.allow || boss || ["Stock in", "Supplier"].includes(TARGETS[k].form)) ? true : false;
  const finish = (ask: Ask, v: string) => { setExtra(x => ({ ...x, [ask.kind]: [...new Set([...(x[ask.kind] ?? []), v])] })); setStack(s => s.filter(a => a !== ask)); setTimeout(() => ask.done(v), 30); setVersion(x => x + 1); };
  const ctx: Ctx = {
    can: (k, strict) => k && (TARGETS[k] || k === "dept" || k === "product") ? allowed(k) || !strict : !strict,
    text: (k, label) => k === "dept" ? "Add new department" : k === "product" && owner ? "Add new product" : k && TARGETS[k] && allowed(k) ? `Add new ${TARGETS[k].what}` : `Add new ${label.toLowerCase()}`,
    open: a => setStack(s => [...s, a]), more: k => (k && extra[k]) || [], version
  };
  const known = (a: Ask) => (TARGETS[a.kind] || a.kind === "product") && allowed(a.kind);
  const byName = async (a: Ask, v: string) => {
    if (a.kind === "dept") { await must(db.from("departments").insert({ name: v })); await reload(); }
    // remembered for next time; the choice still works here if it cannot be saved
    else if (a.kind && !TARGETS[a.kind] && a.kind !== "product") await db.from("records").insert({ form: "List option", data: { List: a.kind, Value: v } });
    finish(a, v);
  };
  return <Context.Provider value={ctx}>{children}{stack.map((a, i) => <Modal key={i} title={ctx.text(a.kind, a.label)} onClose={() => setStack(s => s.filter(x => x !== a))}>
    {known(a) ? a.kind === "product" ? <ProductForm depts={depts} products={products} start={{ name: a.typed }} onSaved={async v => { await reload(); finish(a, v); }} /> : <RecordAdd ask={a} depts={depts} onSaved={v => finish(a, v)} /> : <NameAdd ask={a} save={v => byName(a, v)} />}</Modal>)}</Context.Provider>;
}
