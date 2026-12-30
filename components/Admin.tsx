"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { ugx } from "@/lib/calc";
import { btn, ghost, input, Card, Field, Table, useAction, type Dept, type Me, type Product } from "./ui";
export function Approvals() {
  type Req = { id: number; reason: string; transactions: { entry_date: string; amount: number; description: string | null } };
  const [list, setList] = useState<Req[]>([]); const { run, note } = useAction();
  const load = async () => setList((await must(db.from("delete_requests").select("*,transactions(entry_date,amount,description)").eq("status", "pending"))) as Req[]);
  useEffect(() => { run(load, ""); }, []);
  const decide = (id: number, approve: boolean) => run(async () => { await must(db.rpc("decide_delete", { request: id, approve })); await load(); }, approve ? "Approved." : "Rejected.");
  return <>{note}<Card title="Delete requests"><Table empty="No requests waiting." head={["Entry", "Reason", "Decision"]} rows={list.map(r => [`${r.transactions.entry_date} ${ugx(Number(r.transactions.amount))} ${r.transactions.description ?? ""}`, r.reason,
    <div key="d" className="flex gap-1"><button className={ghost} onClick={() => decide(r.id, true)}>Approve</button><button className={ghost} onClick={() => decide(r.id, false)}>Reject</button></div>])} /></Card></>;
}
export function Prices({ depts, products, reload }: { depts: Dept[]; products: Product[]; reload: () => Promise<void> }) {
  const [f, setF] = useState({ name: "", unit: "", unit_price: "", department_id: "" }); const { busy, run, note } = useAction();
  const save = (e: React.FormEvent) => { e.preventDefault(); run(async () => { await must(db.from("products").upsert({ ...f, name: f.name.trim(), unit_price: Number(f.unit_price), department_id: Number(f.department_id) }, { onConflict: "name" })); setF({ name: "", unit: "", unit_price: "", department_id: "" }); await reload(); }); };
  return <>{note}<Card title="Add or update a price"><form onSubmit={save} className="grid gap-3 sm:grid-cols-4">
    <Field label="Product"><input required className={input} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="Unit"><input required className={input} value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })} /></Field>
    <Field label="Price (UGX)"><input required type="number" min="0" className={input} value={f.unit_price} onChange={e => setF({ ...f, unit_price: e.target.value })} /></Field>
    <Field label="Department"><select required className={input} value={f.department_id} onChange={e => setF({ ...f, department_id: e.target.value })}><option value="">Choose…</option>{depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
    <button className={btn} disabled={busy}>Save price</button></form></Card>
    <Card title="Price list"><Table head={["Product", "Unit", "Price", ""]} rows={products.map(p => [p.name, p.unit, ugx(Number(p.unit_price)), <button key="e" className={ghost} onClick={() => setF({ name: p.name, unit: p.unit, unit_price: String(p.unit_price), department_id: String(p.department_id) })}>Edit</button>])} /></Card></>;
}
export function Users({ me }: { me: Me }) {
  const [list, setList] = useState<Me[]>([]), [f, setF] = useState({ full_name: "", email: "", password: "", role: "staff" }); const { busy, run, note } = useAction();
  const load = async () => setList((await must(db.from("profiles").select("*").order("full_name"))) as Me[]);
  useEffect(() => { run(load, ""); }, []);
  const create = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { data } = await db.auth.getSession();
    const res = await fetch("/api/users", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(f) });
    if (!res.ok) throw new Error((await res.json()).error);
    setF({ full_name: "", email: "", password: "", role: "staff" }); await load(); }, "Login created."); };
  const update = (id: string, patch: Partial<Me>) => run(async () => { await must(db.from("profiles").update(patch).eq("id", id)); await load(); });
  return <>{note}<Card title="Create a login"><form onSubmit={create} className="grid gap-3 sm:grid-cols-4">
    <Field label="Full name"><input required className={input} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></Field>
    <Field label="Email"><input required type="email" className={input} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
    <Field label="Temporary password"><input required minLength={8} type="password" autoComplete="new-password" className={input} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
    <Field label="Role"><select className={input} value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option value="staff">staff</option><option value="manager">manager</option><option value="owner">owner</option></select></Field>
    <button className={btn} disabled={busy}>Create login</button></form></Card>
    <Card title="People"><Table head={["Name", "Role", "Access"]} rows={list.map(p => [p.full_name,
      <select key="r" className={input} disabled={p.id === me.id} value={p.role} onChange={e => update(p.id, { role: e.target.value as Me["role"] })}><option>staff</option><option>manager</option><option>owner</option></select>,
      <button key="a" className={ghost} disabled={p.id === me.id} onClick={() => update(p.id, { active: !p.active })}>{p.active ? "Deactivate" : "Activate"}</button>])} /></Card></>;
}
export function Audit() {
  type Log = { id: number; at: string; user_id: string | null; action: string; table_name: string | null; old_data: unknown; new_data: unknown };
  const [log, setLog] = useState<Log[]>([]), [names, setNames] = useState<Record<string, string>>({}), [limit, setLimit] = useState(100); const { run, note } = useAction();
  useEffect(() => { run(async () => { setLog((await must(db.from("audit_log").select("*").order("id", { ascending: false }).limit(limit))) as Log[]);
    setNames(Object.fromEntries(((await must(db.from("profiles").select("id,full_name"))) as { id: string; full_name: string }[]).map(p => [p.id, p.full_name]))); }, ""); }, [limit]);
  return <>{note}<Card title="Audit trail"><Table head={["When", "Who", "Action", "Details"]} rows={log.map(x => [new Date(x.at).toLocaleString("en-GB", { timeZone: "Africa/Kampala" }), names[x.user_id ?? ""] ?? "system", `${x.action} ${x.table_name ?? ""}`,
    x.table_name ? <details key="d"><summary>View</summary><pre className="max-w-md whitespace-pre-wrap text-xs">{`Before: ${JSON.stringify(x.old_data)}\nAfter: ${JSON.stringify(x.new_data)}`}</pre></details> : ""])} /><button className={`${ghost} mt-3`} onClick={() => setLimit(limit + 200)}>Show more</button></Card></>;
}
export function Password() {
  const [p, setP] = useState(""); const { busy, run, note } = useAction();
  return <>{note}<Card title="Change password"><form className="flex max-w-md flex-wrap gap-2" onSubmit={e => { e.preventDefault(); run(async () => { await must(db.auth.updateUser({ password: p })); setP(""); }, "Password changed."); }}>
    <input required minLength={8} type="password" placeholder="New password (8+ characters)" className={input} value={p} onChange={e => setP(e.target.value)} /><button className={btn} disabled={busy}>Change password</button></form></Card></>;
}
