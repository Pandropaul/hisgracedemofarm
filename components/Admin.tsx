"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { ugx, type Tx } from "@/lib/calc";
import { named } from "@/lib/forms";
import ProductForm from "./ProductForm";
import { Badge, Box, btn, Combo, ghost, input, Card, Field, Modal, Table, useAction, type Dept, type Me, type Product } from "./ui";
type Fix = { id: string; target: "records" | "transactions"; target_id: string; action: string; new_data: Record<string, unknown> | null; reason: string; requested_by: string };
/** corrections to saved logs, and requests for stock: managers and the owner */
export function Corrections({ me }: { me: Me }) {
  const [list, setList] = useState<(Fix & { old: Record<string, unknown>; what: string })[]>([]), [reqs, setReqs] = useState<{ id: string; created_by: string; data: Record<string, string | number> }[]>([]), [who, setWho] = useState<Record<string, string>>({}); const { busy, run, note } = useAction();
  const load = async () => {
    const c = (await must(db.from("corrections").select("*").eq("status", "pending").order("requested_at"))) as Fix[], ids = (t: string) => c.filter(x => x.target === t).map(x => x.target_id);
    const recs = ids("records").length ? (await must(db.from("records").select("id,form,data").in("id", ids("records")))) as { id: string; form: string; data: Record<string, unknown> }[] : [], tx = ids("transactions").length ? (await must(db.from("transactions").select("*").in("id", ids("transactions")))) as (Record<string, unknown> & { id: string })[] : [];
    setList(c.map(x => { const r = recs.find(y => y.id === x.target_id), t = tx.find(y => y.id === x.target_id); return { ...x, old: r?.data ?? t ?? {}, what: r ? named(r.form) : `${t?.kind === "income" ? "Income" : "Expense"} ${t?.entry_date ?? ""}` }; }));
    setReqs((await must(db.from("records").select("id,created_by,data").eq("form", "Stock request").eq("data->>Status", "Waiting").is("deleted_at", null))) as typeof reqs);
    setWho(Object.fromEntries(((await must(db.from("profiles").select("id,full_name"))) as { id: string; full_name: string }[]).map(p => [p.id, p.full_name])));
  };
  useEffect(() => { run(load, ""); }, []);
  const decide = (x: Fix, approve: boolean) => run(async () => { await must(db.rpc("decide_correction", { request: x.id, approve })); await load(); }, approve ? "Approved. The old values stay in the audit trail." : "Rejected. Nothing was changed.");
  const stock = (id: string, approve: boolean) => run(async () => { await must(db.rpc("decide_request", { rec: id, approve })); await load(); }, approve ? "Approved. The storekeeper can issue it." : "Rejected.");
  const show = (v: unknown) => v == null || v === "" ? "blank" : String(v), skip = ["Stage", "Status", "Request", "Entered as", "Number", "Closed on", "Harvested on"];
  const diff = (x: Fix & { old: Record<string, unknown> }) => x.action === "remove" ? <b>Remove this record</b> : <ul>{[...new Set([...Object.keys(x.new_data ?? {}), ...(x.target === "records" ? Object.keys(x.old) : [])])].filter(k => !skip.includes(k) && show(x.old[k]) !== show(x.new_data?.[k])).map(k => <li key={k}>{named(k)}: <s className="text-slate-500">{show(x.old[k])}</s> → <b>{show(x.new_data?.[k])}</b></li>)}</ul>;
  return <>{note}<Card title={`Corrections waiting (${list.length})`}><Table empty="No corrections are waiting." head={["Asked by", "Record", "Change", "Reason", "Actions"]} rows={list.map(x => [who[x.requested_by], x.what, diff(x), x.reason,
    x.target === "transactions" && me.role !== "owner" ? "The owner decides" : x.requested_by === me.id && me.role !== "owner" ? "Someone else must decide" : <div key="d" className="flex gap-1"><button className={btn} disabled={busy} onClick={() => decide(x, true)}>Approve</button><button className={ghost} disabled={busy} onClick={() => decide(x, false)}>Reject</button></div>])} /></Card>
    <Card title={`Stock requests (${reqs.length})`}><Table empty="No stock requests are waiting." head={["Asked by", "Item", "Quantity", "For", "Reason", "Actions"]} rows={reqs.map(r => [who[r.created_by], r.data.Item, r.data.Quantity, `${r.data.Department} ${r.data.Batch ?? r.data.Block ?? "(shared)"}`, r.data["Reason for request"], <div key="d" className="flex gap-1"><button className={btn} disabled={busy} onClick={() => stock(r.id, true)}>Approve</button><button className={ghost} disabled={busy} onClick={() => stock(r.id, false)}>Reject</button></div>])} /></Card></>;
}
export function Approvals({ depts }: { depts: Dept[] }) {
  type Req = { id: number; reason: string; transactions: { entry_date: string; amount: number; description: string | null } };
  type Exp = Tx & { documents: { storage_path: string }[] };
  const [list, setList] = useState<Req[]>([]), [exp, setExp] = useState<Exp[]>([]), [who, setWho] = useState<Record<string, string>>({}); const { busy, run, note } = useAction();
  const load = async () => {
    setExp((await must(db.from("transactions").select("*,documents(storage_path)").eq("status", "pending").is("deleted_at", null).order("entry_date"))) as Exp[]);
    setList((await must(db.from("delete_requests").select("*,transactions(entry_date,amount,description)").eq("status", "pending"))) as Req[]);
    setWho(Object.fromEntries(((await must(db.from("profiles").select("id,full_name"))) as { id: string; full_name: string }[]).map(p => [p.id, p.full_name])));
  };
  useEffect(() => { run(load, ""); }, []);
  const decide = (id: number, approve: boolean) => run(async () => { await must(db.rpc("decide_delete", { request: id, approve })); await load(); }, approve ? "Deleted." : "Kept.");
  const expense = (x: Exp, approve: boolean) => { if (!approve && x.source_record && !confirm("This came from payroll or a broiler batch. Rejecting it also removes that record. Continue?")) return; run(async () => { await must(db.rpc("decide_expense", { entry: x.id, approve })); await load(); }, approve ? "Entry approved." : "Entry rejected."); };
  const open = (path: string) => { const w = window.open("", "_blank"); run(async () => { const d = await must(db.storage.from("documents").createSignedUrl(path, 60)); if (w && d) w.location.href = d.signedUrl; }, ""); };
  return <>{note}<Card title={`Money entries waiting (${exp.length})`}><Table empty="No entries are waiting." head={["Date", "Type", "Entered by", "Item", "Category", "Department", "Amount", "Actions"]} rows={exp.map(x => [x.entry_date, x.kind === "income" ? "Income (backdated)" : "Expense", who[x.created_by], x.description, x.category, depts.find(d => d.id === x.department_id)?.name, ugx(Number(x.amount)),
    <div key="d" className="flex flex-wrap gap-1"><button className={btn} disabled={busy} onClick={() => expense(x, true)}>Approve</button><button className={ghost} disabled={busy} onClick={() => expense(x, false)}>Reject</button>{x.documents.map((d, i) => <button key={i} className={ghost} onClick={() => open(d.storage_path)}>File {i + 1}</button>)}</div>])} /></Card>
    <Card title={`Delete requests (${list.length})`}><Table empty="No requests waiting." head={["Entry", "Reason", "Actions"]} rows={list.map(r => [`${r.transactions.entry_date} ${ugx(Number(r.transactions.amount))} ${r.transactions.description ?? ""}`, r.reason,
    <div key="d" className="flex gap-1"><button className={btn} disabled={busy} onClick={() => decide(r.id, true)}>Approve</button><button className={ghost} disabled={busy} onClick={() => decide(r.id, false)}>Reject</button></div>])} /></Card></>;
}
export function Prices({ depts, products, reload }: { depts: Dept[]; products: Product[]; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<Partial<Product> | null>(null), [saved, setSaved] = useState("");
  return <>{saved && <p role="status" className="mb-3 rounded-xl bg-yellow-100 px-3 py-2 text-sm">{saved}</p>}
    <Card title="Products and prices" action={<button className={btn} onClick={() => setEdit({})}>＋ Add product</button>}><Table head={["Product", "Category", "Department", "Unit", "Selling price", "Cost price", "Margin", "Code", "Status", "Actions"]} rows={products.map(p => { const s = Number(p.unit_price), c = Number(p.cost_price ?? 0);
      return [p.name, p.category, depts.find(d => d.id === p.department_id)?.name, p.unit, s ? ugx(s) : <Badge key="n" tone="red">Price not set</Badge>, c ? ugx(c) : "", s && c ? ugx(s - c) : "", p.code, p.active === false ? "Off sale" : "On sale", <button key="e" className={ghost} onClick={() => setEdit(p)}>{s ? "Edit" : "Set price"}</button>]; })} /></Card>
    {edit && <Modal title={edit.id ? "Edit product" : "Add a product"} onClose={() => setEdit(null)}><ProductForm depts={depts} products={products} start={edit} onSaved={async name => { await reload(); setEdit(null); setSaved(`${name} saved.`); }} /></Modal>}</>;
}
const JOBS: Record<string, Me["role"]> = { "Farm owner": "owner", "Farm manager": "manager", Accountant: "manager", Supervisor: "manager", Cashier: "staff", Storekeeper: "storekeeper", "Veterinary officer": "staff", Agronomist: "staff", "Field worker": "staff", "Poultry attendant": "staff", Herdsman: "staff", Driver: "staff", Intern: "staff" };
const ACCESS = { staff: "Attendant: daily logs, stock requests, sales", storekeeper: "Storekeeper: receive and issue stock", manager: "Manager: everything except reports, prices and settings", owner: "Owner: everything" };
export function Users({ me }: { me: Me }) {
  const empty = { full_name: "", email: "", password: "", role: "staff" as Me["role"], job_title: "" };
  const [list, setList] = useState<Me[]>([]), [f, setF] = useState(empty), [open, setOpen] = useState(false); const { busy, run, note } = useAction();
  const load = async () => setList((await must(db.from("profiles").select("*").order("full_name"))) as Me[]);
  useEffect(() => { run(load, ""); }, []);
  const create = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { data } = await db.auth.getSession();
    const res = await fetch("/api/users", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(f) });
    if (!res.ok) throw new Error((await res.json()).error);
    setF(empty); setOpen(false); await load(); }, "User added. They can sign in now."); };
  const update = (id: string, patch: Partial<Me>) => run(async () => { await must(db.from("profiles").update(patch).eq("id", id)); await load(); });
  const jobs = [...new Set([...Object.keys(JOBS), ...list.map(p => p.job_title ?? "").filter(Boolean)])];
  return <>{!open && note}<Card title={`Users (${list.length})`} action={<button className={btn} onClick={() => setOpen(true)}>＋ Add new user</button>}><Table head={["Name", "Job", "Access", "Houses", "Status", "Actions"]} rows={list.map(p => [p.full_name, p.job_title,
      p.id === me.id ? "Owner (you)" : <select key="r" aria-label={`Access for ${p.full_name}`} className={`${input} !w-36`} value={p.role} onChange={e => update(p.id, { role: e.target.value as Me["role"] })}><option value="staff">Attendant</option><option value="storekeeper">Storekeeper</option><option value="manager">Manager</option><option value="owner">Owner</option></select>,
      p.role === "staff" ? <button key="h" className={ghost} onClick={() => { const x = prompt("Poultry houses this person looks after, separated by commas. Leave blank for all.", (p.assigned ?? []).join(", ")); if (x != null) update(p.id, { assigned: x.split(",").map(h => h.trim()).filter(Boolean) }); }}>{p.assigned?.length ? p.assigned.join(", ") : "All houses"}</button> : "",
      <Badge key="s" tone={p.active ? "green" : "red"}>{p.active ? "Active" : "Off"}</Badge>, p.id === me.id ? "" : <button key="a" className={ghost} onClick={() => update(p.id, { active: !p.active })}>{p.active ? "Deactivate" : "Activate"}</button>])} /></Card>
    {open && <Modal title="Add new user" onClose={() => setOpen(false)}>{note}<form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name *"><input required className={input} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></Field>
      <Box label="Job *"><Combo kind="role" label="Job" required value={f.job_title} onChange={v => setF({ ...f, job_title: v, role: JOBS[v] ?? f.role })} options={jobs} /></Box>
      <Field label="Email *"><input required type="email" className={input} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
      <Field label="Temporary password (8+) *"><input required minLength={8} type="password" autoComplete="new-password" className={input} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="What they can open *"><select className={input} value={f.role} onChange={e => setF({ ...f, role: e.target.value as Me["role"] })}>{Object.entries(ACCESS).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></Field></div>
      <button className={btn} disabled={busy}>Add user</button></form></Modal>}</>;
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
