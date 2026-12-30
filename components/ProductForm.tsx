"use client";
import { useState } from "react";
import { db, must } from "@/lib/supabase";
import { lists } from "@/lib/forms";
import { Box, btn, Combo, Field, input, useAction, type Dept, type Product } from "./ui";
const CATS = ["Poultry products", "Dairy", "Livestock", "Crops", "Fruits", "Processed", "Nursery", "By-products", "Services"];
export default function ProductForm({ depts, products, start, onSaved }: { depts: Dept[]; products: Product[]; start: Partial<Product>; onSaved: (name: string) => Promise<void> | void }) {
  const [f, setF] = useState({ name: start.name ?? "", category: start.category ?? "", unit: start.unit ?? "", unit_price: start.unit_price ? String(start.unit_price) : "", cost_price: start.cost_price ? String(start.cost_price) : "", code: start.code ?? "", description: start.description ?? "", dept: depts.find(d => d.id === start.department_id)?.name ?? "", active: start.active !== false });
  const { busy, run, note } = useAction(); const set = (k: string) => (v: string) => setF({ ...f, [k]: v });
  const uniq = (k: "unit" | "category", more: string[]) => [...new Set([...more, ...products.map(p => String(p[k] ?? "")).filter(Boolean)])];
  const save = (e: React.FormEvent) => { e.preventDefault(); e.stopPropagation(); run(async () => {
    const name = f.name.trim(), clash = products.find(p => p.name.toLowerCase() === name.toLowerCase() && p.id !== start.id);
    if (clash) throw new Error("A product with that name already exists. Edit it instead.");
    if (!(Number(f.unit_price) > 0)) throw new Error("Enter a selling price above zero.");
    const row = { name, category: f.category || null, unit: f.unit, unit_price: Number(f.unit_price), cost_price: f.cost_price ? Number(f.cost_price) : null, code: f.code || null, description: f.description || null, active: f.active, department_id: depts.find(d => d.name === f.dept)?.id };
    if (!row.department_id) throw new Error("Choose the department.");
    await must(start.id ? db.from("products").update(row).eq("id", start.id) : db.from("products").insert(row)); await onSaved(name); }); };
  return <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">{note && <div className="sm:col-span-2">{note}</div>}
    <Field label="Product name *"><input required className={input} value={f.name} onChange={e => set("name")(e.target.value)} /></Field>
    <Box label="Category"><Combo kind="prodcat" label="Category" value={f.category} onChange={set("category")} options={uniq("category", CATS)} /></Box>
    <Box label="Unit *"><Combo kind="unit" label="Unit" required value={f.unit} onChange={set("unit")} options={uniq("unit", lists("unit"))} /></Box>
    <Box label="Department *"><Combo kind="dept" label="Product department" required strict value={f.dept} onChange={set("dept")} options={depts.map(d => d.name)} /></Box>
    <Field label="Selling price (UGX) *"><input required type="number" min="1" className={input} value={f.unit_price} onChange={e => set("unit_price")(e.target.value)} /></Field>
    <Field label="Cost price (UGX)"><input type="number" min="0" className={input} value={f.cost_price} onChange={e => set("cost_price")(e.target.value)} /></Field>
    <Field label="Product code"><input className={input} value={f.code} onChange={e => set("code")(e.target.value)} /></Field>
    <Field label="Description"><input className={input} value={f.description} onChange={e => set("description")(e.target.value)} /></Field>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />Available for sale</label>
    <div><button className={btn} disabled={busy}>Save product</button></div></form>;
}
